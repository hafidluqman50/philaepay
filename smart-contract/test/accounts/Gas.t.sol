// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {stdJson} from "forge-std/StdJson.sol";
import {MLDSAVerifier} from "../../src/accounts/MLDSAVerifier.sol";

contract GasTest is Test {
    using stdJson for string;

    function testVerifyGas() public {
        string memory j = vm.readFile("test/fixtures/mldsa65.json");
        bytes memory pk = j.readBytes("$.publicKey");
        bytes32 d = bytes32(j.readBytes("$.digest"));
        bytes memory sig = j.readBytes("$.signature");

        MLDSAVerifier v = new MLDSAVerifier();

        uint256 before = gasleft();
        bool ok = v.verify(pk, d, sig);
        uint256 used = before - gasleft();

        assertTrue(ok);
        emit log_named_uint("ML-DSA-65 verify gas (32-byte digest)", used);
        emit log_named_uint("block gas limit headroom", 30_000_000 - used);
    }
}
