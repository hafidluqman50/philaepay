// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {
    MerchantRegistry,
    EmptyPublicKeyHash,
    ZeroAddress,
    EmptyCategoryMask,
    NotMerchantOwner,
    MerchantNotFound
} from "../src/MerchantRegistry.sol";

contract MerchantRegistryTest is Test {
    MerchantRegistry private registry;

    address private merchant;
    address private payout;
    address private other;

    uint8 private constant SUBSCRIPTIONS = 1;
    uint32 private constant MASK = uint32(1) << SUBSCRIPTIONS;

    function setUp() public {
        registry = new MerchantRegistry();
        merchant = makeAddr("merchant");
        payout = makeAddr("payout");
        other = makeAddr("other");
    }

    function test_register_storesMerchant() public {
        vm.prank(merchant);
        uint256 merchantId =
            registry.register(keccak256("pubkey"), "https://example.test/1.json", SUBSCRIPTIONS, MASK, payout);

        MerchantRegistry.Merchant memory stored = registry.merchantOf(merchantId);

        assertEq(merchantId, 1, "first merchant id");
        assertEq(stored.owner, merchant, "owner");
        assertEq(stored.payout, payout, "payout");
        assertEq(stored.publicKeyHash, keccak256("pubkey"), "key hash");
        assertEq(stored.categoryMask, MASK, "category mask");
        assertTrue(stored.active, "active");
    }

    function test_register_rejectsEmptyKey() public {
        vm.prank(merchant);
        vm.expectRevert(EmptyPublicKeyHash.selector);
        registry.register(bytes32(0), "uri", SUBSCRIPTIONS, MASK, payout);
    }

    function test_register_rejectsZeroPayout() public {
        vm.prank(merchant);
        vm.expectRevert(ZeroAddress.selector);
        registry.register(keccak256("pubkey"), "uri", SUBSCRIPTIONS, MASK, address(0));
    }

    function test_register_rejectsEmptyMask() public {
        vm.prank(merchant);
        vm.expectRevert(EmptyCategoryMask.selector);
        registry.register(keccak256("pubkey"), "uri", SUBSCRIPTIONS, 0, payout);
    }

    function test_update_isOwnerOnly() public {
        vm.prank(merchant);
        registry.register(keccak256("pubkey"), "uri", SUBSCRIPTIONS, MASK, payout);

        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(NotMerchantOwner.selector, 1, other));
        registry.update(1, keccak256("pubkey2"), "uri2", SUBSCRIPTIONS, MASK, other);

        vm.prank(merchant);
        registry.update(1, keccak256("pubkey2"), "uri2", SUBSCRIPTIONS, MASK, other);

        MerchantRegistry.Merchant memory stored = registry.merchantOf(1);
        assertEq(stored.payout, other, "payout updated");
        assertEq(stored.publicKeyHash, keccak256("pubkey2"), "key updated");
    }

    function test_deactivate_isOwnerOnly() public {
        vm.prank(merchant);
        registry.register(keccak256("pubkey"), "uri", SUBSCRIPTIONS, MASK, payout);

        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(NotMerchantOwner.selector, 1, other));
        registry.deactivate(1);

        vm.prank(merchant);
        registry.deactivate(1);

        MerchantRegistry.Merchant memory stored = registry.merchantOf(1);
        assertFalse(stored.active, "deactivated");
    }

    function test_merchantOf_rejectsUnknown() public {
        vm.expectRevert(abi.encodeWithSelector(MerchantNotFound.selector, 99));
        registry.merchantOf(99);
    }
}
