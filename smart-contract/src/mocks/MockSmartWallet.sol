// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

contract MockSmartWallet {
    bytes4 private constant MAGIC_VALUE = 0x1626ba7e;

    function isValidSignature(bytes32, bytes calldata) external pure returns (bytes4) {
        return MAGIC_VALUE;
    }
}
