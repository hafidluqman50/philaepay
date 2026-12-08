// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {PhilaeAccount} from "./PhilaeAccount.sol";

/// @notice Deterministic deployment of ML-DSA accounts.
/// @dev The address depends only on the verifier, the owner key hash and the salt,
///      so it can be computed and funded before deployment.
contract PhilaeAccountFactory {
    address public immutable VERIFIER;

    mapping(bytes32 accountHash => address account) public accountOf;

    event AccountDeployed(bytes32 indexed accountHash, address indexed account, bytes32 indexed pkHash);

    error AlreadyDeployed(address account);

    constructor(address verifier) {
        VERIFIER = verifier;
    }

    function accountHash(bytes32 pkHash, bytes32 salt) public pure returns (bytes32) {
        return keccak256(abi.encode(pkHash, salt));
    }

    function createAccount(bytes32 pkHash, bytes32 salt) external returns (address account) {
        bytes32 hash = accountHash(pkHash, salt);
        if (accountOf[hash] != address(0)) revert AlreadyDeployed(accountOf[hash]);

        account = address(
            new PhilaeAccount{salt: hash}(VERIFIER, pkHash)
        );

        accountOf[hash] = account;

        emit AccountDeployed(hash, address(account), pkHash);

        return address(account);
    }

    function accountAddress(bytes32 pkHash, bytes32 salt) external view returns (address) {
        bytes32 hash = accountHash(pkHash, salt);

        return address(
            uint160(
                uint256(
                    keccak256(
                        abi.encodePacked(
                            bytes1(0xff), address(this), hash, keccak256(_creationCode(pkHash))
                        )
                    )
                )
            )
        );
    }

    function _creationCode(bytes32 pkHash) internal view returns (bytes memory) {
        return abi.encodePacked(type(PhilaeAccount).creationCode, abi.encode(VERIFIER, pkHash));
    }
}
