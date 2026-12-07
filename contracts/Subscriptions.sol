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
/// @dev Skeleton created in MON-104. Core flows implemented in MON-114.
///      Failed pulls emit PullFailed and increment failure count rather than reverting.
contract Subscriptions is Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint8 public constant DEFAULT_MAX_FAILURES = 3;

    IERC20 public immutable token;

    error ZeroAddress();

    constructor(address token_, address initialOwner_) Ownable(initialOwner_) {
        if (token_ == address(0)) revert ZeroAddress();
        token = IERC20(token_);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }
}
