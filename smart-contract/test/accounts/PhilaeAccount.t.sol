// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {stdJson} from "forge-std/StdJson.sol";
import {PhilaeAccount} from "../../src/accounts/PhilaeAccount.sol";
import {PhilaeAccountFactory} from "../../src/accounts/PhilaeAccountFactory.sol";
import {MLDSAVerifier} from "../../src/accounts/MLDSAVerifier.sol";

contract CountingTarget {
    uint256 public calls;

    function ping() external returns (uint256) {
        calls += 1;

        return calls;
    }
}

contract PhilaeAccountTest is Test {
    using stdJson for string;

    bytes4 constant ERC1271_MAGIC = 0x1626ba7e;
    bytes4 constant ERC1271_INVALID = 0xffffffff;

    MLDSAVerifier verifier;
    PhilaeAccountFactory factory;
    PhilaeAccount account;

    bytes publicKey;
    bytes32 digest;
    bytes mlDsaSignature;
    bytes32 pkHash;

    function setUp() public {
        string memory json = vm.readFile("test/fixtures/mldsa65.json");
        publicKey = json.readBytes("$.publicKey");
        digest = bytes32(json.readBytes("$.digest"));
        mlDsaSignature = json.readBytes("$.signature");
        pkHash = keccak256(publicKey);

        verifier = new MLDSAVerifier();
        factory = new PhilaeAccountFactory(address(verifier));
        account = PhilaeAccount(payable(factory.createAccount(pkHash, bytes32(uint256(1)))));
    }

    function testVerifierAcceptsIndependentSignature() public view {
        assertTrue(verifier.verify(publicKey, digest, mlDsaSignature), "valid ML-DSA-65 signature must verify");
    }

    function testVerifierRejectsWrongDigest() public view {
        bytes32 other = keccak256("not the signed digest");
        assertFalse(verifier.verify(publicKey, other, mlDsaSignature), "wrong digest must fail");
    }

    function testVerifierRejectsTamperedSignature() public view {
        bytes memory tampered = mlDsaSignature;
        tampered[100] = bytes1(uint8(tampered[100]) ^ 0xff);
        assertFalse(verifier.verify(publicKey, digest, tampered), "tampered signature must fail");
    }

    function testVerifierRejectsWrongKeyHashAtAccountLevel() public {
        bytes memory otherKey = publicKey;
        otherKey[10] = bytes1(uint8(otherKey[10]) ^ 0x01);
        bool ok = account.isValidSignature(digest, abi.encode(otherKey, mlDsaSignature)) == ERC1271_MAGIC;
        assertFalse(ok, "public key that does not match PK_HASH must be rejected");
    }

    function testErc1271AcceptsOwnerSignature() public view {
        bytes4 result = account.isValidSignature(digest, abi.encode(publicKey, mlDsaSignature));
        assertEq(result, ERC1271_MAGIC, "ERC-1271 must accept the ML-DSA owner signature");
    }

    function testErc1271RejectsOtherDigest() public {
        bytes4 result = account.isValidSignature(keccak256("other"), abi.encode(publicKey, mlDsaSignature));
        assertEq(result, ERC1271_INVALID, "ERC-1271 must reject an unsigned digest");
    }

    function testFactoryAddressMatchesDeployedAccount() public view {
        address predicted = factory.accountAddress(pkHash, bytes32(uint256(1)));
        assertEq(predicted, address(account), "counterfactual address must match the deployed account");
    }

    function testFactoryCannotDeploySameAccountTwice() public {
        vm.expectRevert(abi.encodeWithSelector(PhilaeAccountFactory.AlreadyDeployed.selector, address(account)));
        factory.createAccount(pkHash, bytes32(uint256(1)));
    }
}
