// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @title TUSD8Probe (Spike MON-102)
/// @notice Verifies on-chain ERC-20 behavior of tUSD8 on Aevum Testnet:
///         raw return data, bool return value, transferFrom + transfer round-trip,
///         and exact balance-delta accounting (confirming zero transfer fee).
contract TUSD8Probe {
    error TransferFromFailed();
    error TransferFailed();

    event RoundTripCompleted(
        address indexed token,
        address indexed sender,
        address indexed recipient,
        uint256 requestedAmount,
        uint256 receivedDelta,
        uint256 sentDelta,
        uint256 transferFromReturnLen,
        bool transferFromDecodedTrue,
        uint256 transferReturnLen,
        bool transferDecodedTrue
    );

    /// @notice Pulls `amount` of `token` from `msg.sender` and forwards what arrived to `recipient`.
    function roundTrip(address token, address recipient, uint256 amount)
        external
        returns (uint256 receivedDelta, uint256 sentDelta)
    {
        uint256 fromReturnLen;
        bool decodedFrom;
        {
            uint256 selfBefore = IERC20(token).balanceOf(address(this));
            (bool okFrom, bytes memory retFrom) =
                token.call(abi.encodeCall(IERC20.transferFrom, (msg.sender, address(this), amount)));
            if (!okFrom) revert TransferFromFailed();
            receivedDelta = IERC20(token).balanceOf(address(this)) - selfBefore;
            fromReturnLen = retFrom.length;
            decodedFrom = fromReturnLen == 32 && abi.decode(retFrom, (bool));
        }

        uint256 toReturnLen;
        bool decodedTo;
        {
            uint256 recipientBefore = IERC20(token).balanceOf(recipient);
            (bool okTo, bytes memory retTo) =
                token.call(abi.encodeCall(IERC20.transfer, (recipient, receivedDelta)));
            if (!okTo) revert TransferFailed();
            sentDelta = IERC20(token).balanceOf(recipient) - recipientBefore;
            toReturnLen = retTo.length;
            decodedTo = toReturnLen == 32 && abi.decode(retTo, (bool));
        }

        emit RoundTripCompleted(
            token,
            msg.sender,
            recipient,
            amount,
            receivedDelta,
            sentDelta,
            fromReturnLen,
            decodedFrom,
            toReturnLen,
            decodedTo
        );
    }
}
