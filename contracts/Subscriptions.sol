// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title Subscriptions
/// @notice Recurring pull-payment plans for tUSD8 on QDay Aevum Testnet (chain 44005).
/// @dev Compiled for Shanghai EVM (no Cancun opcodes).
///      - `subscribe` executes the first pull immediately.
///      - `pull` is permissionless once `nextDue` passes. Short balance or allowance
///        emits `PullFailed` and increments `failures` WITHOUT reverting, lapsing
///        the subscription at `maxFailures`.
///      - Missed billing periods are NEVER retroactively back-charged.
///      - The owner can update default platform fee parameters and pause creation of
///        new plans/subscriptions, but NEVER has any function to move user funds.
contract Subscriptions is Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint16 public constant BPS_DENOMINATOR = 10_000;
    uint16 public constant DEFAULT_PLATFORM_FEE_BPS = 300; // 3.00%
    uint16 public constant MAX_PLATFORM_FEE_BPS = 1_000; // 10.00% hard cap
    uint8 public constant MAX_RECIPIENTS = 5;
    uint8 public constant DEFAULT_MAX_FAILURES = 3;

    enum SubStatus {
        Active,
        Cancelled,
        Lapsed
    }

    struct Split {
        address recipient;
        uint16 bps;
    }

    struct CreatePlanParams {
        bytes32 planId;
        uint256 amount;
        uint64 interval;
        uint8 maxFailures; // 0 uses DEFAULT_MAX_FAILURES (3)
        bytes32 metadataHash;
        bool useCustomFee;
        uint16 customFeeBps;
        Split[] splits;
    }

    struct PlanRecord {
        bytes32 id;
        address merchant;
        uint256 amount;
        uint64 interval;
        uint8 maxFailures;
        bytes32 metadataHash;
        uint16 feeBps;
        bool active;
    }

    struct PlanView {
        bytes32 id;
        address merchant;
        address token;
        uint256 amount;
        uint64 interval;
        uint8 maxFailures;
        bytes32 metadataHash;
        uint16 feeBps;
        bool active;
        Split[] splits;
    }

    struct SubscriptionRecord {
        bytes32 id;
        bytes32 planId;
        address merchant;
        address subscriber;
        uint64 createdAt;
        uint64 nextDue;
        uint8 failures;
        SubStatus status;
    }

    IERC20 public immutable token;
    address public platformFeeRecipient;
    uint16 public defaultPlatformFeeBps;

    uint256 private _planNonce;
    uint256 private _subNonce;

    mapping(bytes32 => PlanRecord) private _plans;
    mapping(bytes32 => Split[]) private _planSplits;
    mapping(address => bytes32[]) private _merchantPlans;

    mapping(bytes32 => SubscriptionRecord) private _subscriptions;
    mapping(address => bytes32[]) private _subscriberSubs;
    mapping(bytes32 => bytes32[]) private _planSubs;

    // -------------------------------------------------------------------------
    // Errors
    // -------------------------------------------------------------------------

    error ZeroAddress();
    error FeeAboveCap(uint16 requestedBps, uint16 maxBps);
    error InvalidAmount();
    error InvalidInterval();
    error InvalidSplitCount(uint256 count);
    error InvalidSplitBps();
    error InvalidSplitSum(uint256 sumBps);
    error PlanAlreadyExists(bytes32 planId);
    error PlanNotFound(bytes32 planId);
    error PlanInactive(bytes32 planId);
    error NotPlanMerchant(bytes32 planId, address caller);
    error SubscriptionNotFound(bytes32 subId);
    error SubscriptionNotActive(bytes32 subId, SubStatus status);
    error NotSubscriber(bytes32 subId, address caller);
    error PullNotDue(bytes32 subId, uint64 nextDue);
    error ExactAmountRequired(uint256 expected, uint256 received);

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------

    event PlatformFeeUpdated(address indexed recipient, uint16 feeBps);

    event PlanCreated(
        bytes32 indexed planId,
        address indexed merchant,
        uint256 amount,
        uint64 interval,
        uint8 maxFailures,
        uint16 feeBps,
        bytes32 metadataHash
    );

    event PlanStatusUpdated(bytes32 indexed planId, address indexed merchant, bool active);

    event Subscribed(
        bytes32 indexed subId,
        address indexed merchant,
        bytes32 indexed planId,
        address subscriber,
        uint256 amount,
        uint64 nextDue
    );

    event PullSucceeded(
        bytes32 indexed subId,
        address indexed merchant,
        address indexed subscriber,
        uint256 amount,
        uint256 platformFee,
        uint256 netDistributed,
        uint64 nextDue
    );

    event PullFailed(
        bytes32 indexed subId,
        address indexed merchant,
        address indexed subscriber,
        uint256 amount,
        string reason,
        uint8 failures,
        uint64 nextDue
    );

    event SubscriptionCancelled(
        bytes32 indexed subId,
        address indexed merchant,
        address indexed subscriber
    );

    event SubscriptionLapsed(
        bytes32 indexed subId,
        address indexed merchant,
        address indexed subscriber,
        uint8 failures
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
    // Plans & Subscriptions (MON-114)
    // -------------------------------------------------------------------------

    /// @notice Create a recurring subscription plan with basis-point split recipients.
    function createPlan(CreatePlanParams calldata params)
        external
        whenNotPaused
        returns (bytes32 planId)
    {
        if (params.amount == 0) revert InvalidAmount();
        if (params.interval == 0) revert InvalidInterval();

        uint16 feeBps = params.useCustomFee ? params.customFeeBps : defaultPlatformFeeBps;
        if (feeBps > MAX_PLATFORM_FEE_BPS) {
            revert FeeAboveCap(feeBps, MAX_PLATFORM_FEE_BPS);
        }

        uint8 maxFailures = params.maxFailures == 0 ? DEFAULT_MAX_FAILURES : params.maxFailures;

        planId = params.planId == bytes32(0)
            ? keccak256(
                abi.encode(
                    block.chainid,
                    address(this),
                    msg.sender,
                    ++_planNonce,
                    params.amount,
                    params.interval
                )
            )
            : params.planId;

        if (_plans[planId].merchant != address(0)) revert PlanAlreadyExists(planId);

        _validateAndStoreSplits(planId, params.splits);

        _plans[planId] = PlanRecord({
            id: planId,
            merchant: msg.sender,
            amount: params.amount,
            interval: params.interval,
            maxFailures: maxFailures,
            metadataHash: params.metadataHash,
            feeBps: feeBps,
            active: true
        });

        _merchantPlans[msg.sender].push(planId);

        emit PlanCreated(
            planId,
            msg.sender,
            params.amount,
            params.interval,
            maxFailures,
            feeBps,
            params.metadataHash
        );
    }

    /// @notice Convenience overload creating a single-recipient (100% merchant) plan.
    function createSimplePlan(
        uint256 amount,
        uint64 interval,
        uint8 maxFailures,
        bytes32 metadataHash
    ) external whenNotPaused returns (bytes32 planId) {
        if (amount == 0) revert InvalidAmount();
        if (interval == 0) revert InvalidInterval();

        uint8 effectiveMaxFailures = maxFailures == 0 ? DEFAULT_MAX_FAILURES : maxFailures;
        uint16 feeBps = defaultPlatformFeeBps;

        planId = keccak256(
            abi.encode(block.chainid, address(this), msg.sender, ++_planNonce, amount, interval)
        );

        _planSplits[planId].push(Split({recipient: msg.sender, bps: BPS_DENOMINATOR}));

        _plans[planId] = PlanRecord({
            id: planId,
            merchant: msg.sender,
            amount: amount,
            interval: interval,
            maxFailures: effectiveMaxFailures,
            metadataHash: metadataHash,
            feeBps: feeBps,
            active: true
        });

        _merchantPlans[msg.sender].push(planId);

        emit PlanCreated(
            planId,
            msg.sender,
            amount,
            interval,
            effectiveMaxFailures,
            feeBps,
            metadataHash
        );
    }

    /// @notice Enable or disable new subscriptions on a merchant's plan.
    function setPlanActive(bytes32 planId, bool active) external {
        PlanRecord storage plan = _requirePlan(planId);
        if (msg.sender != plan.merchant) revert NotPlanMerchant(planId, msg.sender);
        plan.active = active;
        emit PlanStatusUpdated(planId, msg.sender, active);
    }

    /// @notice Subscribe to `planId` and execute the first billing pull immediately.
    function subscribe(bytes32 planId) external whenNotPaused nonReentrant returns (bytes32 subId) {
        PlanRecord storage plan = _requirePlan(planId);
        if (!plan.active) revert PlanInactive(planId);

        subId = keccak256(
            abi.encode(block.chainid, address(this), planId, msg.sender, ++_subNonce)
        );

        uint64 nextDue = uint64(block.timestamp) + plan.interval;

        _subscriptions[subId] = SubscriptionRecord({
            id: subId,
            planId: planId,
            merchant: plan.merchant,
            subscriber: msg.sender,
            createdAt: uint64(block.timestamp),
            nextDue: nextDue,
            failures: 0,
            status: SubStatus.Active
        });

        _subscriberSubs[msg.sender].push(subId);
        _planSubs[planId].push(subId);

        (uint256 platformFee, uint256 net) = _pullAndDistribute(
            planId,
            msg.sender,
            plan.feeBps,
            plan.amount
        );

        emit Subscribed(subId, plan.merchant, planId, msg.sender, plan.amount, nextDue);
        emit PullSucceeded(subId, plan.merchant, msg.sender, plan.amount, platformFee, net, nextDue);
    }

    /// @notice Permissionless scheduled pull once `nextDue` has arrived.
    ///         Checks balance & allowance up front: if either is short, emits `PullFailed`,
    ///         increments `failures`, lapses at `maxFailures`, and returns `false` WITHOUT reverting.
    ///         Missed intervals are never retroactively back-charged.
    function pull(bytes32 subId) external nonReentrant returns (bool succeeded) {
        SubscriptionRecord storage sub = _requireSubscription(subId);
        if (sub.status != SubStatus.Active) revert SubscriptionNotActive(subId, sub.status);
        if (block.timestamp < sub.nextDue) revert PullNotDue(subId, sub.nextDue);

        PlanRecord storage plan = _plans[sub.planId];
        uint256 amount = plan.amount;
        address subscriber = sub.subscriber;

        uint256 allowance = token.allowance(subscriber, address(this));
        uint256 balance = token.balanceOf(subscriber);

        uint64 nextDue = _advanceDue(sub.nextDue, plan.interval);

        if (allowance < amount || balance < amount) {
            string memory reason = allowance < amount
                ? "INSUFFICIENT_ALLOWANCE"
                : "INSUFFICIENT_BALANCE";

            uint8 newFailures = sub.failures + 1;
            sub.failures = newFailures;
            sub.nextDue = nextDue;

            if (newFailures >= plan.maxFailures) {
                sub.status = SubStatus.Lapsed;
            }

            emit PullFailed(
                subId,
                plan.merchant,
                subscriber,
                amount,
                reason,
                newFailures,
                nextDue
            );

            if (sub.status == SubStatus.Lapsed) {
                emit SubscriptionLapsed(subId, plan.merchant, subscriber, newFailures);
            }

            return false;
        }

        sub.failures = 0;
        sub.nextDue = nextDue;

        (uint256 platformFee, uint256 net) = _pullAndDistribute(
            sub.planId,
            subscriber,
            plan.feeBps,
            amount
        );

        emit PullSucceeded(subId, plan.merchant, subscriber, amount, platformFee, net, nextDue);
        return true;
    }

    /// @notice Cancel an active subscription at any time (subscriber only).
    function cancel(bytes32 subId) external {
        SubscriptionRecord storage sub = _requireSubscription(subId);
        if (msg.sender != sub.subscriber) revert NotSubscriber(subId, msg.sender);
        if (sub.status != SubStatus.Active) revert SubscriptionNotActive(subId, sub.status);

        sub.status = SubStatus.Cancelled;
        emit SubscriptionCancelled(subId, sub.merchant, sub.subscriber);
    }

    // -------------------------------------------------------------------------
    // Views
    // -------------------------------------------------------------------------

    function getPlan(bytes32 planId) external view returns (PlanView memory viewData) {
        PlanRecord storage p = _requirePlan(planId);
        Split[] storage storedSplits = _planSplits[planId];
        Split[] memory splitsCopy = new Split[](storedSplits.length);
        for (uint256 i = 0; i < storedSplits.length; ++i) {
            splitsCopy[i] = storedSplits[i];
        }

        viewData = PlanView({
            id: p.id,
            merchant: p.merchant,
            token: address(token),
            amount: p.amount,
            interval: p.interval,
            maxFailures: p.maxFailures,
            metadataHash: p.metadataHash,
            feeBps: p.feeBps,
            active: p.active,
            splits: splitsCopy
        });
    }

    function getSubscription(bytes32 subId)
        external
        view
        returns (SubscriptionRecord memory)
    {
        return _requireSubscription(subId);
    }

    function plansOf(address merchant) external view returns (bytes32[] memory) {
        return _merchantPlans[merchant];
    }

    function subscriptionsOf(address subscriber) external view returns (bytes32[] memory) {
        return _subscriberSubs[subscriber];
    }

    function subscriptionsOfPlan(bytes32 planId) external view returns (bytes32[] memory) {
        return _planSubs[planId];
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------

    /// @dev Preserves cadence (`previousDue + interval`) when pulled within the current interval,
    ///      or jumps forward to `block.timestamp + interval` if one or more periods were missed,
    ///      guaranteeing missed periods can never be back-charged.
    function _advanceDue(uint64 previousDue, uint64 interval) internal view returns (uint64) {
        uint64 candidate = previousDue + interval;
        if (candidate > uint64(block.timestamp)) {
            return candidate;
        }
        return uint64(block.timestamp) + interval;
    }

    function _validateAndStoreSplits(bytes32 planId, Split[] calldata splits) internal {
        uint256 len = splits.length;
        if (len == 0 || len > MAX_RECIPIENTS) revert InvalidSplitCount(len);

        uint256 sumBps = 0;
        for (uint256 i = 0; i < len; ++i) {
            if (splits[i].recipient == address(0)) revert ZeroAddress();
            if (splits[i].bps == 0) revert InvalidSplitBps();
            sumBps += splits[i].bps;
            _planSplits[planId].push(splits[i]);
        }
        if (sumBps != BPS_DENOMINATOR) revert InvalidSplitSum(sumBps);
    }

    function _pullAndDistribute(
        bytes32 planId,
        address subscriber,
        uint16 feeBps,
        uint256 amount
    ) internal returns (uint256 platformFee, uint256 net) {
        uint256 balanceBefore = token.balanceOf(address(this));
        token.safeTransferFrom(subscriber, address(this), amount);
        uint256 received = token.balanceOf(address(this)) - balanceBefore;
        if (received != amount) {
            revert ExactAmountRequired(amount, received);
        }

        platformFee = (amount * uint256(feeBps)) / BPS_DENOMINATOR;
        net = amount - platformFee;

        Split[] storage splits = _planSplits[planId];
        uint256 len = splits.length;
        uint256[] memory payouts = new uint256[](len);
        uint256 allocated = 0;

        for (uint256 i = 1; i < len; ++i) {
            uint256 share = (net * uint256(splits[i].bps)) / BPS_DENOMINATOR;
            payouts[i] = share;
            allocated += share;
        }
        payouts[0] = net - allocated;

        if (platformFee > 0) {
            token.safeTransfer(platformFeeRecipient, platformFee);
        }

        for (uint256 i = 0; i < len; ++i) {
            if (payouts[i] > 0) {
                token.safeTransfer(splits[i].recipient, payouts[i]);
            }
        }
    }

    function _requirePlan(bytes32 planId) internal view returns (PlanRecord storage plan) {
        plan = _plans[planId];
        if (plan.merchant == address(0)) revert PlanNotFound(planId);
    }

    function _requireSubscription(bytes32 subId)
        internal
        view
        returns (SubscriptionRecord storage sub)
    {
        sub = _subscriptions[subId];
        if (sub.subscriber == address(0)) revert SubscriptionNotFound(subId);
    }
}
