// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {MLDSA} from "mldsa-source/MLDSA.sol";
import {ML_DSA_65} from "mldsa-source/IMLDSAVerifier.sol";

interface IMLDSAVerifier {
    function verify(bytes calldata publicKey, bytes32 message, bytes calldata signature)
        external
        view
        returns (bool);
}

/// @notice Adapter over the pinned ML-DSA verifier. Only ML-DSA-65 is accepted.
/// @dev The vendored library is compiled from `lib/mldsa` with
///      `patches/0001-shanghai-mcopy.patch` applied, because Aevum rejects MCOPY.
contract MLDSAVerifier is IMLDSAVerifier {
    uint256 public constant PUBLIC_KEY_BYTES = 1952;
    uint256 public constant SIGNATURE_BYTES = 3309;

    error InvalidLengths();

    function verify(bytes calldata publicKey, bytes32 message, bytes calldata signature)
        external
        view
        returns (bool)
    {
        if (publicKey.length != PUBLIC_KEY_BYTES || signature.length != SIGNATURE_BYTES) {
            return false;
        }

        return MLDSA.verify(ML_DSA_65, publicKey, abi.encodePacked(message), signature);
    }
}
