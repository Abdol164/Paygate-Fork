// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title EIP712Verifier (Spike MON-101)
/// @notice Verifies EIP-712 typed-data hashing and ECDSA ecrecover on QDay Aevum
///         Testnet (chain 44005). Confirms whether gasless signed intents (MON-126)
///         can be supported safely.
contract EIP712Verifier is EIP712 {
    struct SignedIntent {
        bytes32 id;
        address merchant;
        uint256 amount;
        bytes32 metadataHash;
        uint64 expiry;
    }

    bytes32 public constant SIGNED_INTENT_TYPEHASH = keccak256(
        "SignedIntent(bytes32 id,address merchant,uint256 amount,bytes32 metadataHash,uint64 expiry)"
    );

    constructor() EIP712("PayGateSpike", "1") {}

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    function hashIntent(SignedIntent calldata intent) public view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(
                SIGNED_INTENT_TYPEHASH,
                intent.id,
                intent.merchant,
                intent.amount,
                intent.metadataHash,
                intent.expiry
            )
        );
        return _hashTypedDataV4(structHash);
    }

    function verify(SignedIntent calldata intent, bytes calldata signature)
        external
        view
        returns (address signer)
    {
        bytes32 digest = hashIntent(intent);
        signer = ECDSA.recover(digest, signature);
    }
}
