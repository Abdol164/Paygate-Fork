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
/// @dev Skeleton created in MON-104. Core flows implemented in MON-105..109 & MON-128.
///      Admin can update platform fee parameters and pause new intent creation,
///      but NEVER has any function to move or custody user funds.
contract PayGate is Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint16 public constant BPS_DENOMINATOR = 10_000;
    uint16 public constant DEFAULT_PLATFORM_FEE_BPS = 300; // 3.00%
    uint16 public constant MAX_PLATFORM_FEE_BPS = 1_000; // 10.00% hard cap
    uint8 public constant MAX_RECIPIENTS = 5;

    IERC20 public immutable token;
    address public platformFeeRecipient;
    uint16 public defaultPlatformFeeBps;

    error ZeroAddress();
    error FeeAboveCap(uint16 requestedBps, uint16 maxBps);

    event PlatformFeeUpdated(address indexed recipient, uint16 feeBps);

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
}
