// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title GuardProbe (Spike MON-103)
/// @notice Verifies that OpenZeppelin v5 ReentrancyGuard compiled with
///         solc 0.8.24 + evmVersion "shanghai" deploys and executes cleanly
///         on QDay Aevum Testnet (chain 44005) without emitting Cancun opcodes.
contract GuardProbe is ReentrancyGuard {
    uint256 public counter;
    address public lastCaller;

    event Pinged(address indexed caller, uint256 newCounter);

    function ping() external nonReentrant returns (uint256 newCount) {
        newCount = ++counter;
        lastCaller = msg.sender;
        emit Pinged(msg.sender, newCount);
    }
}
