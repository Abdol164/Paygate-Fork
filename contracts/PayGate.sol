// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title PayGate
/// @notice Payment-intent protocol for tUSD8 on QDay Aevum Testnet (chain 44005).
/// @dev Compiled for Shanghai EVM (no Cancun opcodes). Covers payment intents,
///      basis-point split settlement with dust-free rounding, held refund windows,
///      and scoped on-chain spending mandates for payment agents.
///      The contract owner can update default platform fee parameters and pause
///      creation of new intents, but NEVER has any function to move user funds.
contract PayGate is Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint16 public constant BPS_DENOMINATOR = 10_000;
    uint16 public constant DEFAULT_PLATFORM_FEE_BPS = 300; // 3.00%
    uint16 public constant MAX_PLATFORM_FEE_BPS = 1_000; // 10.00% hard cap
    uint8 public constant MAX_RECIPIENTS = 5;

    enum IntentStatus {
        Pending,
        Paid,
        Finalized,
        Refunded,
        Expired,
        Cancelled
    }

    struct Split {
        address recipient;
        uint16 bps;
    }

    struct CreateIntentParams {
        bytes32 id;
        uint256 amount;
        bytes32 metadataHash;
        uint64 expiry;
        uint64 refundWindow;
        bool payerRefundable;
        bool useCustomFee;
        uint16 customFeeBps;
        Split[] splits;
    }

    struct NewIntentInput {
        bytes32 id;
        address merchant;
        uint256 amount;
        bytes32 metadataHash;
        uint64 expiry;
        uint64 refundWindow;
        bool payerRefundable;
        uint16 feeBps;
        string referenceText;
    }

    struct IntentRecord {
        bytes32 id;
        address merchant;
        uint256 amount;
        bytes32 metadataHash;
        uint64 createdAt;
        uint64 expiry;
        uint64 refundWindow;
        bool payerRefundable;
        uint16 feeBps;
        address payer;
        uint64 paidAt;
        uint256 refunded;
        IntentStatus status;
        string referenceText;
    }

    struct IntentView {
        bytes32 id;
        address merchant;
        address token;
        uint256 amount;
        bytes32 metadataHash;
        uint64 createdAt;
        uint64 expiry;
        uint64 expiresAt;
        uint64 refundWindow;
        bool payerRefundable;
        uint16 feeBps;
        address payer;
        uint64 paidAt;
        uint256 refunded;
        IntentStatus status;
        string referenceText;
        Split[] splits;
    }

    struct MandateRecord {
        bytes32 id;
        address payer;
        address spender;
        uint256 capPerPeriod;
        uint64 period;
        uint64 createdAt;
        uint64 expiry;
        uint256 currentPeriodIndex;
        uint256 spentInPeriod;
        bool hasAllowlist;
        bool revoked;
    }

    struct MandateView {
        bytes32 id;
        address payer;
        address spender;
        uint256 capPerPeriod;
        uint64 period;
        uint64 createdAt;
        uint64 expiry;
        uint256 currentPeriodIndex;
        uint256 spentInPeriod;
        uint256 remainingInPeriod;
        bool hasAllowlist;
        bool revoked;
        address[] allowedMerchants;
    }

    IERC20 public immutable token;
    address public platformFeeRecipient;
    uint16 public defaultPlatformFeeBps;

    uint256 private _intentNonce;
    uint256 private _mandateNonce;

    mapping(bytes32 => IntentRecord) private _intents;
    mapping(bytes32 => Split[]) private _intentSplits;
    mapping(address => bytes32[]) private _merchantIntents;

    mapping(bytes32 => MandateRecord) private _mandates;
    mapping(bytes32 => address[]) private _mandateMerchantList;
    mapping(bytes32 => mapping(address => bool)) private _mandateAllowedMerchant;
    mapping(address => bytes32[]) private _payerMandates;
    mapping(address => bytes32[]) private _spenderMandates;

    // -------------------------------------------------------------------------
    // Errors
    // -------------------------------------------------------------------------

    error ZeroAddress();
    error FeeAboveCap(uint16 requestedBps, uint16 maxBps);
    error InvalidAmount();
    error InvalidExpiry(uint64 expiry, uint64 currentTimestamp);
    error InvalidSplitCount(uint256 count);
    error InvalidSplitLengthMismatch(uint256 recipientsLen, uint256 bpsLen);
    error InvalidSplitBps();
    error InvalidSplitSum(uint256 sumBps);
    error IntentAlreadyExists(bytes32 id);
    error IntentNotFound(bytes32 id);
    error InvalidIntentStatus(bytes32 id, IntentStatus current);
    error IntentIsExpired(bytes32 id, uint64 expiry);
    error IntentNotExpired(bytes32 id, uint64 expiry);
    error NotMerchant(bytes32 id, address caller);
    error NotPayer(bytes32 id, address caller);
    error ExactAmountRequired(uint256 expected, uint256 received);
    error PayerRefundDisabled(bytes32 id);
    error RefundWindowClosed(bytes32 id, uint256 windowEnd);
    error RefundWindowActive(bytes32 id, uint256 windowEnd);
    error InvalidRefundAmount(uint256 requested, uint256 remaining);

    error InvalidPeriod();
    error MandateAlreadyExists(bytes32 mandateId);
    error MandateNotFound(bytes32 mandateId);
    error NotMandatePayer(bytes32 mandateId, address caller);
    error NotMandateSpender(bytes32 mandateId, address caller);
    error MandateIsRevoked(bytes32 mandateId);
    error MandateExpired(bytes32 mandateId, uint64 expiry);
    error MerchantNotAllowed(bytes32 mandateId, address merchant);
    error MandateCapExceeded(bytes32 mandateId, uint256 requested, uint256 remaining);

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------

    event PlatformFeeUpdated(address indexed recipient, uint16 feeBps);

    event IntentCreated(
        bytes32 indexed id,
        address indexed merchant,
        uint256 amount,
        bytes32 metadataHash,
        uint64 expiry,
        uint64 refundWindow,
        bool payerRefundable,
        uint16 feeBps
    );

    event IntentPaid(
        bytes32 indexed id,
        address indexed merchant,
        address indexed payer,
        uint256 amount,
        uint64 refundWindow
    );

    event IntentRefunded(
        bytes32 indexed id,
        address indexed merchant,
        address indexed payer,
        uint256 refundAmount,
        uint256 totalRefunded,
        address triggeredBy
    );

    event IntentFinalized(
        bytes32 indexed id,
        address indexed merchant,
        uint256 settledAmount,
        uint256 platformFee,
        uint256 netDistributed
    );

    event IntentCancelled(bytes32 indexed id, address indexed merchant);

    event IntentExpired(bytes32 indexed id, address indexed merchant, uint64 expiry);

    event MandateGranted(
        bytes32 indexed mandateId,
        address indexed payer,
        address indexed spender,
        uint256 capPerPeriod,
        uint64 period,
        uint64 expiry,
        bool hasAllowlist
    );

    event MandatePaid(
        bytes32 indexed mandateId,
        address indexed payer,
        address indexed spender,
        bytes32 intentId,
        address merchant,
        uint256 amount,
        uint256 spentInPeriod
    );

    event MandateRevoked(
        bytes32 indexed mandateId,
        address indexed payer,
        address indexed spender
    );

    // -------------------------------------------------------------------------
    // Constructor & Owner Configuration
    // -------------------------------------------------------------------------

    constructor(address token_, address initialOwner_, address platformFeeRecipient_)
        Ownable(initialOwner_)
    {
        if (token_ == address(0) || platformFeeRecipient_ == address(0)) {
            revert ZeroAddress();
        }
        token = IERC20(token_);
        platformFeeRecipient = platformFeeRecipient_;
        defaultPlatformFeeBps = DEFAULT_PLATFORM_FEE_BPS;
        emit PlatformFeeUpdated(platformFeeRecipient_, DEFAULT_PLATFORM_FEE_BPS);
    }

    function setPlatformFee(address recipient_, uint16 feeBps_) external onlyOwner {
        if (recipient_ == address(0)) revert ZeroAddress();
        if (feeBps_ > MAX_PLATFORM_FEE_BPS) {
            revert FeeAboveCap(feeBps_, MAX_PLATFORM_FEE_BPS);
        }
        platformFeeRecipient = recipient_;
        defaultPlatformFeeBps = feeBps_;
        emit PlatformFeeUpdated(recipient_, feeBps_);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    // -------------------------------------------------------------------------
    // Intent Lifecycle (MON-105, MON-106, MON-107, MON-109)
    // -------------------------------------------------------------------------

    /// @notice Canonical PRD intent creation with explicit splits, metadata hash, and optional fee override.
    function createIntent(CreateIntentParams calldata params)
        external
        whenNotPaused
        returns (bytes32 intentId)
    {
        uint16 feeBps = params.useCustomFee ? params.customFeeBps : defaultPlatformFeeBps;
        if (feeBps > MAX_PLATFORM_FEE_BPS) {
            revert FeeAboveCap(feeBps, MAX_PLATFORM_FEE_BPS);
        }

        intentId = _resolveIntentId(params.id, msg.sender, params.amount, params.metadataHash);
        _validateAndStoreSplits(intentId, params.splits);
        _storeNewIntent(
            NewIntentInput({
                id: intentId,
                merchant: msg.sender,
                amount: params.amount,
                metadataHash: params.metadataHash,
                expiry: params.expiry,
                refundWindow: params.refundWindow,
                payerRefundable: params.payerRefundable,
                feeBps: feeBps,
                referenceText: ""
            })
        );
    }

    /// @notice Frontend-friendly overload matching Dashboard/PayButton parameters.
    ///         Empty `recipients`/`bps` arrays convenience-default to 100% (10,000 bps) to `merchant`.
    function createIntent(
        address merchant,
        uint256 amount,
        uint64 expiresAt,
        uint64 refundSeconds,
        address[] calldata recipients,
        uint16[] calldata bps,
        string calldata referenceText
    ) external whenNotPaused returns (bytes32 intentId) {
        if (merchant == address(0)) revert ZeroAddress();
        if (recipients.length != bps.length) {
            revert InvalidSplitLengthMismatch(recipients.length, bps.length);
        }

        intentId = _resolveIntentId(bytes32(0), merchant, amount, keccak256(bytes(referenceText)));

        if (recipients.length == 0) {
            _intentSplits[intentId].push(Split({recipient: merchant, bps: BPS_DENOMINATOR}));
        } else {
            Split[] memory splits = new Split[](recipients.length);
            for (uint256 i = 0; i < recipients.length; ++i) {
                splits[i] = Split({recipient: recipients[i], bps: bps[i]});
            }
            _validateAndStoreSplitsMemory(intentId, splits);
        }

        _storeNewIntent(
            NewIntentInput({
                id: intentId,
                merchant: merchant,
                amount: amount,
                metadataHash: keccak256(bytes(referenceText)),
                expiry: expiresAt,
                refundWindow: refundSeconds,
                payerRefundable: refundSeconds > 0,
                feeBps: defaultPlatformFeeBps,
                referenceText: referenceText
            })
        );
    }

    /// @notice Cancel a pending, unexpired intent (merchant only).
    function cancel(bytes32 id) external {
        IntentRecord storage intent = _requireIntent(id);
        if (msg.sender != intent.merchant) revert NotMerchant(id, msg.sender);
        if (intent.status != IntentStatus.Pending) revert InvalidIntentStatus(id, intent.status);
        if (block.timestamp >= intent.expiry) revert IntentIsExpired(id, intent.expiry);

        intent.status = IntentStatus.Cancelled;
        emit IntentCancelled(id, intent.merchant);
    }

    /// @notice Mark a pending intent as Expired once its expiry timestamp has passed.
    function expire(bytes32 id) external {
        IntentRecord storage intent = _requireIntent(id);
        if (intent.status != IntentStatus.Pending) revert InvalidIntentStatus(id, intent.status);
        if (block.timestamp < intent.expiry) revert IntentNotExpired(id, intent.expiry);

        intent.status = IntentStatus.Expired;
        emit IntentExpired(id, intent.merchant, intent.expiry);
    }

    /// @notice Pay an exact-amount intent in tUSD8 prior to expiry.
    ///         Verifies the contract's actual token balance delta to reject fee-on-transfer tokens.
    function pay(bytes32 id) external nonReentrant {
        _payIntent(id, msg.sender);
    }

    /// @notice Payer self-refunds the remaining held amount inside the active refund window.
    function refund(bytes32 id) external nonReentrant {
        IntentRecord storage intent = _requireIntent(id);
        if (intent.status != IntentStatus.Paid) revert InvalidIntentStatus(id, intent.status);
        if (!intent.payerRefundable) revert PayerRefundDisabled(id);
        if (msg.sender != intent.payer) revert NotPayer(id, msg.sender);

        uint256 windowEnd = uint256(intent.paidAt) + uint256(intent.refundWindow);
        if (block.timestamp >= windowEnd) revert RefundWindowClosed(id, windowEnd);

        uint256 remaining = intent.amount - intent.refunded;
        intent.refunded = intent.amount;
        intent.status = IntentStatus.Refunded;

        token.safeTransfer(intent.payer, remaining);
        emit IntentRefunded(id, intent.merchant, intent.payer, remaining, intent.amount, msg.sender);
    }

    /// @notice Merchant refunds part or all of the remaining held amount at any time before finalize.
    function merchantRefund(bytes32 id, uint256 refundAmount) external nonReentrant {
        IntentRecord storage intent = _requireIntent(id);
        if (intent.status != IntentStatus.Paid) revert InvalidIntentStatus(id, intent.status);
        if (msg.sender != intent.merchant) revert NotMerchant(id, msg.sender);

        uint256 remaining = intent.amount - intent.refunded;
        if (refundAmount == 0 || refundAmount > remaining) {
            revert InvalidRefundAmount(refundAmount, remaining);
        }

        intent.refunded += refundAmount;
        if (intent.refunded == intent.amount) {
            intent.status = IntentStatus.Refunded;
        }

        token.safeTransfer(intent.payer, refundAmount);
        emit IntentRefunded(id, intent.merchant, intent.payer, refundAmount, intent.refunded, msg.sender);
    }

    /// @notice Permissionless settlement after the refund window closes.
    function finalize(bytes32 id) external nonReentrant {
        IntentRecord storage intent = _requireIntent(id);
        if (intent.status != IntentStatus.Paid) revert InvalidIntentStatus(id, intent.status);

        uint256 windowEnd = uint256(intent.paidAt) + uint256(intent.refundWindow);
        if (block.timestamp < windowEnd) revert RefundWindowActive(id, windowEnd);

        uint256 remaining = intent.amount - intent.refunded;
        intent.status = IntentStatus.Finalized;

        _distribute(id, intent.merchant, intent.feeBps, remaining);
    }

    // -------------------------------------------------------------------------
    // Spending Mandates (MON-128)
    // -------------------------------------------------------------------------

    /// @notice Grant a scoped spending mandate allowing `spender` (e.g. an autonomous payment agent)
    ///         to pay intents from `msg.sender`'s tUSD8 allowance within a per-period budget cap.
    function grantMandate(
        bytes32 mandateId,
        address spender,
        uint256 capPerPeriod,
        uint64 period,
        uint64 expiry,
        address[] calldata allowedMerchants
    ) external whenNotPaused returns (bytes32 id) {
        if (spender == address(0)) revert ZeroAddress();
        if (capPerPeriod == 0) revert InvalidAmount();
        if (period == 0) revert InvalidPeriod();
        if (expiry <= block.timestamp) revert InvalidExpiry(expiry, uint64(block.timestamp));

        id = mandateId == bytes32(0)
            ? keccak256(
                abi.encode(
                    block.chainid,
                    address(this),
                    msg.sender,
                    spender,
                    ++_mandateNonce,
                    capPerPeriod
                )
            )
            : mandateId;

        if (_mandates[id].payer != address(0)) revert MandateAlreadyExists(id);

        bool hasAllowlist = allowedMerchants.length > 0;
        for (uint256 i = 0; i < allowedMerchants.length; ++i) {
            address m = allowedMerchants[i];
            if (m == address(0)) revert ZeroAddress();
            if (!_mandateAllowedMerchant[id][m]) {
                _mandateAllowedMerchant[id][m] = true;
                _mandateMerchantList[id].push(m);
            }
        }

        _mandates[id] = MandateRecord({
            id: id,
            payer: msg.sender,
            spender: spender,
            capPerPeriod: capPerPeriod,
            period: period,
            createdAt: uint64(block.timestamp),
            expiry: expiry,
            currentPeriodIndex: 0,
            spentInPeriod: 0,
            hasAllowlist: hasAllowlist,
            revoked: false
        });

        _payerMandates[msg.sender].push(id);
        _spenderMandates[spender].push(id);

        emit MandateGranted(id, msg.sender, spender, capPerPeriod, period, expiry, hasAllowlist);
    }

    /// @notice Execute an intent payment using `mandateId` from the mandate payer's tUSD8 allowance.
    function payWithMandate(bytes32 mandateId, bytes32 intentId) external nonReentrant {
        MandateRecord storage mandate = _mandates[mandateId];
        if (mandate.payer == address(0)) revert MandateNotFound(mandateId);
        if (mandate.revoked) revert MandateIsRevoked(mandateId);
        if (msg.sender != mandate.spender) revert NotMandateSpender(mandateId, msg.sender);
        if (block.timestamp >= mandate.expiry) revert MandateExpired(mandateId, mandate.expiry);

        IntentRecord storage intent = _requireIntent(intentId);
        if (mandate.hasAllowlist && !_mandateAllowedMerchant[mandateId][intent.merchant]) {
            revert MerchantNotAllowed(mandateId, intent.merchant);
        }

        uint256 elapsed = block.timestamp - uint256(mandate.createdAt);
        uint256 periodIndex = elapsed / uint256(mandate.period);
        if (periodIndex > mandate.currentPeriodIndex) {
            mandate.currentPeriodIndex = periodIndex;
            mandate.spentInPeriod = 0;
        }

        uint256 remaining = mandate.capPerPeriod - mandate.spentInPeriod;
        if (intent.amount > remaining) {
            revert MandateCapExceeded(mandateId, intent.amount, remaining);
        }

        mandate.spentInPeriod += intent.amount;
        uint256 newSpent = mandate.spentInPeriod;

        _payIntent(intentId, mandate.payer);

        emit MandatePaid(
            mandateId,
            mandate.payer,
            mandate.spender,
            intentId,
            intent.merchant,
            intent.amount,
            newSpent
        );
    }

    /// @notice Revoke a mandate immediately (takes effect in the same block).
    function revoke(bytes32 mandateId) external {
        MandateRecord storage mandate = _mandates[mandateId];
        if (mandate.payer == address(0)) revert MandateNotFound(mandateId);
        if (msg.sender != mandate.payer) revert NotMandatePayer(mandateId, msg.sender);
        if (mandate.revoked) revert MandateIsRevoked(mandateId);

        mandate.revoked = true;
        emit MandateRevoked(mandateId, mandate.payer, mandate.spender);
    }

    // -------------------------------------------------------------------------
    // Views
    // -------------------------------------------------------------------------

    function getIntent(bytes32 id) external view returns (IntentView memory viewData) {
        IntentRecord storage intent = _requireIntentView(id);
        Split[] storage storedSplits = _intentSplits[id];
        Split[] memory splitsCopy = new Split[](storedSplits.length);
        for (uint256 i = 0; i < storedSplits.length; ++i) {
            splitsCopy[i] = storedSplits[i];
        }

        viewData = IntentView({
            id: intent.id,
            merchant: intent.merchant,
            token: address(token),
            amount: intent.amount,
            metadataHash: intent.metadataHash,
            createdAt: intent.createdAt,
            expiry: intent.expiry,
            expiresAt: intent.expiry,
            refundWindow: intent.refundWindow,
            payerRefundable: intent.payerRefundable,
            feeBps: intent.feeBps,
            payer: intent.payer,
            paidAt: intent.paidAt,
            refunded: intent.refunded,
            status: intent.status,
            referenceText: intent.referenceText,
            splits: splitsCopy
        });
    }

    function getIntentSplits(bytes32 id) external view returns (Split[] memory) {
        _requireIntentView(id);
        return _intentSplits[id];
    }

    function intentsOf(address merchant) external view returns (bytes32[] memory) {
        return _merchantIntents[merchant];
    }

    function getMandate(bytes32 mandateId) external view returns (MandateView memory viewData) {
        MandateRecord storage m = _mandates[mandateId];
        if (m.payer == address(0)) revert MandateNotFound(mandateId);

        (uint256 effectivePeriodIndex, uint256 effectiveSpent, uint256 remaining) = _computeMandateBudget(m);

        viewData = MandateView({
            id: m.id,
            payer: m.payer,
            spender: m.spender,
            capPerPeriod: m.capPerPeriod,
            period: m.period,
            createdAt: m.createdAt,
            expiry: m.expiry,
            currentPeriodIndex: effectivePeriodIndex,
            spentInPeriod: effectiveSpent,
            remainingInPeriod: remaining,
            hasAllowlist: m.hasAllowlist,
            revoked: m.revoked,
            allowedMerchants: _mandateMerchantList[mandateId]
        });
    }

    function isMerchantAllowed(bytes32 mandateId, address merchant) external view returns (bool) {
        MandateRecord storage m = _mandates[mandateId];
        if (m.payer == address(0)) revert MandateNotFound(mandateId);
        if (!m.hasAllowlist) return true;
        return _mandateAllowedMerchant[mandateId][merchant];
    }

    function mandatesOfPayer(address payer) external view returns (bytes32[] memory) {
        return _payerMandates[payer];
    }

    function mandatesOfSpender(address spender) external view returns (bytes32[] memory) {
        return _spenderMandates[spender];
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------

    function _resolveIntentId(
        bytes32 requestedId,
        address merchant,
        uint256 amount,
        bytes32 metadataHash
    ) internal returns (bytes32 intentId) {
        intentId = requestedId == bytes32(0)
            ? keccak256(
                abi.encode(
                    block.chainid,
                    address(this),
                    merchant,
                    ++_intentNonce,
                    amount,
                    metadataHash
                )
            )
            : requestedId;

        if (_intents[intentId].merchant != address(0)) {
            revert IntentAlreadyExists(intentId);
        }
    }

    function _validateAndStoreSplits(bytes32 intentId, Split[] calldata splits) internal {
        uint256 len = splits.length;
        if (len == 0 || len > MAX_RECIPIENTS) revert InvalidSplitCount(len);

        uint256 sumBps = 0;
        for (uint256 i = 0; i < len; ++i) {
            if (splits[i].recipient == address(0)) revert ZeroAddress();
            if (splits[i].bps == 0) revert InvalidSplitBps();
            sumBps += splits[i].bps;
            _intentSplits[intentId].push(splits[i]);
        }
        if (sumBps != BPS_DENOMINATOR) revert InvalidSplitSum(sumBps);
    }

    function _validateAndStoreSplitsMemory(bytes32 intentId, Split[] memory splits) internal {
        uint256 len = splits.length;
        if (len == 0 || len > MAX_RECIPIENTS) revert InvalidSplitCount(len);

        uint256 sumBps = 0;
        for (uint256 i = 0; i < len; ++i) {
            if (splits[i].recipient == address(0)) revert ZeroAddress();
            if (splits[i].bps == 0) revert InvalidSplitBps();
            sumBps += splits[i].bps;
            _intentSplits[intentId].push(splits[i]);
        }
        if (sumBps != BPS_DENOMINATOR) revert InvalidSplitSum(sumBps);
    }

    function _storeNewIntent(NewIntentInput memory input) internal {
        if (input.amount == 0) revert InvalidAmount();
        if (input.expiry <= block.timestamp) {
            revert InvalidExpiry(input.expiry, uint64(block.timestamp));
        }

        _intents[input.id] = IntentRecord({
            id: input.id,
            merchant: input.merchant,
            amount: input.amount,
            metadataHash: input.metadataHash,
            createdAt: uint64(block.timestamp),
            expiry: input.expiry,
            refundWindow: input.refundWindow,
            payerRefundable: input.payerRefundable,
            feeBps: input.feeBps,
            payer: address(0),
            paidAt: 0,
            refunded: 0,
            status: IntentStatus.Pending,
            referenceText: input.referenceText
        });

        _merchantIntents[input.merchant].push(input.id);

        emit IntentCreated(
            input.id,
            input.merchant,
            input.amount,
            input.metadataHash,
            input.expiry,
            input.refundWindow,
            input.payerRefundable,
            input.feeBps
        );
    }

    function _payIntent(bytes32 id, address payer) internal {
        IntentRecord storage intent = _requireIntent(id);
        if (intent.status != IntentStatus.Pending) revert InvalidIntentStatus(id, intent.status);
        if (block.timestamp >= intent.expiry) revert IntentIsExpired(id, intent.expiry);

        uint256 amount = intent.amount;
        uint64 window = intent.refundWindow;

        // Effects that do not depend on post-transfer settlement first, after exact balance-delta pull
        uint256 balanceBefore = token.balanceOf(address(this));
        token.safeTransferFrom(payer, address(this), amount);
        uint256 received = token.balanceOf(address(this)) - balanceBefore;
        if (received != amount) {
            revert ExactAmountRequired(amount, received);
        }

        intent.payer = payer;
        intent.paidAt = uint64(block.timestamp);
        intent.status = window == 0 ? IntentStatus.Finalized : IntentStatus.Paid;

        emit IntentPaid(id, intent.merchant, payer, amount, window);

        if (window == 0) {
            _distribute(id, intent.merchant, intent.feeBps, amount);
        }
    }

    function _distribute(
        bytes32 id,
        address merchant,
        uint16 feeBps,
        uint256 distributable
    ) internal {
        if (distributable == 0) {
            emit IntentFinalized(id, merchant, 0, 0, 0);
            return;
        }

        uint256 platformFee = (distributable * uint256(feeBps)) / BPS_DENOMINATOR;
        uint256 net = distributable - platformFee;

        Split[] storage splits = _intentSplits[id];
        uint256 len = splits.length;
        uint256[] memory payouts = new uint256[](len);
        uint256 allocated = 0;

        for (uint256 i = 1; i < len; ++i) {
            uint256 share = (net * uint256(splits[i].bps)) / BPS_DENOMINATOR;
            payouts[i] = share;
            allocated += share;
        }
        // First recipient gets the remainder so payouts + platformFee == distributable (zero dust).
        payouts[0] = net - allocated;

        if (platformFee > 0) {
            token.safeTransfer(platformFeeRecipient, platformFee);
        }

        for (uint256 i = 0; i < len; ++i) {
            if (payouts[i] > 0) {
                token.safeTransfer(splits[i].recipient, payouts[i]);
            }
        }

        emit IntentFinalized(id, merchant, distributable, platformFee, net);
    }

    function _requireIntent(bytes32 id) internal view returns (IntentRecord storage intent) {
        intent = _intents[id];
        if (intent.merchant == address(0)) revert IntentNotFound(id);
    }

    function _requireIntentView(bytes32 id) internal view returns (IntentRecord storage intent) {
        intent = _intents[id];
        if (intent.merchant == address(0)) revert IntentNotFound(id);
    }

    function _computeMandateBudget(MandateRecord storage m)
        internal
        view
        returns (uint256 effectivePeriodIndex, uint256 effectiveSpent, uint256 remaining)
    {
        if (m.revoked || block.timestamp >= m.expiry) {
            uint256 idx = (block.timestamp - uint256(m.createdAt)) / uint256(m.period);
            uint256 spent = idx > m.currentPeriodIndex ? 0 : m.spentInPeriod;
            return (idx, spent, 0);
        }
        effectivePeriodIndex = (block.timestamp - uint256(m.createdAt)) / uint256(m.period);
        effectiveSpent = effectivePeriodIndex > m.currentPeriodIndex ? 0 : m.spentInPeriod;
        remaining = m.capPerPeriod > effectiveSpent ? m.capPerPeriod - effectiveSpent : 0;
    }
}
