// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {MerchantRegistry} from "../src/MerchantRegistry.sol";
import {
    PhilaePayRouter,
    AmountAboveSessionCap,
    DailyCapExceeded,
    TotalCapExceeded,
    CategoryNotAllowed,
    SessionExpired,
    ZeroDecisionHash,
    SessionInactive,
    MerchantNotAllowed,
    PinnedPayoutMismatch,
    TooManyMerchants,
    SessionNonceUsed,
    SessionGrantExpired,
    DigestMismatch,
    NonceUsed
} from "../src/PhilaePayRouter.sol";
import {MockUSD8} from "../src/mocks/MockUSD8.sol";
import {MockSmartWallet} from "../src/mocks/MockSmartWallet.sol";

contract PhilaePayRouterTest is Test {
    uint8 private constant SUBSCRIPTIONS = 1;
    uint8 private constant UTILITIES = 4;
    uint32 private constant MASK_SUBSCRIPTIONS = uint32(1) << SUBSCRIPTIONS;
    uint32 private constant MASK_SUBSCRIPTIONS_AND_UTILITIES =
        (uint32(1) << SUBSCRIPTIONS) | (uint32(1) << UTILITIES);
    bytes32 private constant AGENT_ID = keccak256("philae-agent");
    uint256 private constant MERCHANT_ID = 1;
    uint256 private constant AMOUNT = 40_000;

    MockUSD8 private token;
    MerchantRegistry private registry;
    PhilaePayRouter private router;

    address private owner;
    uint256 private ownerKey;
    address private sessionKey;
    uint256 private sessionKeyPrivate;
    address private merchantOwner;
    address private payout;
    address private payoutTwo;

    function setUp() public {
        (owner, ownerKey) = makeAddrAndKey("owner");
        (sessionKey, sessionKeyPrivate) = makeAddrAndKey("session");
        merchantOwner = makeAddr("merchantOwner");
        payout = makeAddr("payout");
        payoutTwo = makeAddr("payoutTwo");

        token = new MockUSD8();
        registry = new MerchantRegistry();
        router = new PhilaePayRouter(IERC20(address(token)), registry);

        vm.prank(merchantOwner);
        registry.register(
            keccak256("pubkey"),
            "https://example.test/merchants/1.json",
            SUBSCRIPTIONS,
            MASK_SUBSCRIPTIONS_AND_UTILITIES,
            payout
        );

        token.mint(owner, 1_000_000_000);

        vm.prank(owner);
        token.approve(address(router), type(uint256).max);
    }

    // ─── Helpers ───

    function _merchantIds(uint256 merchantId) internal pure returns (uint256[] memory ids) {
        ids = new uint256[](1);
        ids[0] = merchantId;
    }

    function _grantSession(
        uint128 perPaymentCap,
        uint128 dailyCap,
        uint128 totalCap,
        uint32 categoryMask,
        uint64 expiresAt
    ) internal {
        vm.prank(owner);
        router.setSession(
            sessionKey,
            AGENT_ID,
            perPaymentCap,
            dailyCap,
            totalCap,
            categoryMask,
            expiresAt,
            _merchantIds(MERCHANT_ID)
        );
    }

    function _sign(uint256 key, bytes32 digest) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        return abi.encodePacked(r, s, v);
    }

    function _newPay(
        address signer,
        address to,
        uint256 amount,
        uint8 category,
        bytes32 decisionHash,
        uint256 nonce
    ) internal view returns (PhilaePayRouter.Pay memory payment) {
        payment = PhilaePayRouter.Pay({
            account: owner,
            signer: signer,
            merchantId: MERCHANT_ID,
            to: to,
            amount: amount,
            category: category,
            itemsHash: keccak256("items"),
            issuedAt: uint64(block.timestamp),
            receiptDigest: bytes32(0),
            decisionHash: decisionHash,
            nonce: nonce,
            deadline: uint64(block.timestamp + 1 hours)
        });
        payment.receiptDigest = router.receiptDigestFor(payment);
    }

    function _payAsSession(uint256 amount, uint8 category, bytes32 decisionHash, uint256 nonce) internal {
        PhilaePayRouter.Pay memory payment =
            _newPay(sessionKey, payout, amount, category, decisionHash, nonce);
        router.pay(payment, _sign(sessionKeyPrivate, router.payDigest(payment)));
    }

    function _ownerPermit(uint256 value) internal view returns (PhilaePayRouter.Permit memory permit) {
        uint256 deadline = block.timestamp + 1 hours;
        uint256 nonce = token.nonces(owner);
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256(
                    "Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"
                ),
                owner,
                address(router),
                value,
                nonce,
                deadline
            )
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", token.DOMAIN_SEPARATOR(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(ownerKey, digest);

        permit = PhilaePayRouter.Permit({value: value, deadline: deadline, v: v, r: r, s: s});
    }

    // ─── Session payment ───

    function test_sessionPay_transfersAndCaps() public {
        _grantSession(
            60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days)
        );

        _payAsSession(AMOUNT, SUBSCRIPTIONS, keccak256("decision-1"), 1);

        assertEq(token.balanceOf(payout), AMOUNT, "payout receives the amount");
        assertEq(token.balanceOf(address(router)), 0, "router takes no custody");

        PhilaePayRouter.Session memory session = router.sessions(owner, sessionKey);
        assertEq(session.spentToday, AMOUNT, "daily spend recorded");
        assertEq(session.spentTotal, AMOUNT, "total spend recorded");
    }

    function test_sessionPay_rejectsAbovePerPaymentCap() public {
        _grantSession(
            60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days)
        );

        PhilaePayRouter.Pay memory payment =
            _newPay(sessionKey, payout, 70_000, SUBSCRIPTIONS, keccak256("decision"), 1);
        bytes memory signature = _sign(sessionKeyPrivate, router.payDigest(payment));

        vm.expectRevert(abi.encodeWithSelector(AmountAboveSessionCap.selector, 70_000, 60_000));
        router.pay(payment, signature);
    }

    function test_sessionPay_rejectsAboveDailyCap() public {
        _grantSession(
            60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days)
        );

        _payAsSession(60_000, SUBSCRIPTIONS, keccak256("decision-1"), 1);

        PhilaePayRouter.Pay memory payment =
            _newPay(sessionKey, payout, 60_000, SUBSCRIPTIONS, keccak256("decision-2"), 2);
        bytes memory signature = _sign(sessionKeyPrivate, router.payDigest(payment));

        vm.expectRevert(abi.encodeWithSelector(DailyCapExceeded.selector, 60_000, 100_000, 60_000));
        router.pay(payment, signature);
    }

    function test_sessionPay_rejectsAboveTotalCap() public {
        _grantSession(
            60_000, 1_000_000, 100_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days)
        );

        _payAsSession(60_000, SUBSCRIPTIONS, keccak256("decision-1"), 1);

        PhilaePayRouter.Pay memory payment =
            _newPay(sessionKey, payout, 60_000, SUBSCRIPTIONS, keccak256("decision-2"), 2);
        bytes memory signature = _sign(sessionKeyPrivate, router.payDigest(payment));

        vm.expectRevert(abi.encodeWithSelector(TotalCapExceeded.selector, 60_000, 100_000, 60_000));
        router.pay(payment, signature);
    }

    function test_sessionPay_rejectsCategory() public {
        _grantSession(60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS, uint64(block.timestamp + 30 days));

        PhilaePayRouter.Pay memory payment =
            _newPay(sessionKey, payout, 10_000, UTILITIES, keccak256("decision"), 1);
        bytes memory signature = _sign(sessionKeyPrivate, router.payDigest(payment));

        vm.expectRevert(
            abi.encodeWithSelector(
                CategoryNotAllowed.selector, owner, sessionKey, UTILITIES, MASK_SUBSCRIPTIONS
            )
        );
        router.pay(payment, signature);
    }

    function test_sessionPay_rejectsExpiredSession() public {
        uint64 expiresAt = uint64(block.timestamp + 1 hours);
        _grantSession(60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, expiresAt);

        vm.warp(block.timestamp + 2 hours);

        PhilaePayRouter.Pay memory payment =
            _newPay(sessionKey, payout, 10_000, SUBSCRIPTIONS, keccak256("decision"), 1);
        bytes memory signature = _sign(sessionKeyPrivate, router.payDigest(payment));

        vm.expectRevert(abi.encodeWithSelector(SessionExpired.selector, owner, sessionKey, expiresAt));
        router.pay(payment, signature);
    }

    function test_sessionPay_rejectsZeroDecisionHash() public {
        _grantSession(
            60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days)
        );

        PhilaePayRouter.Pay memory payment = _newPay(sessionKey, payout, 10_000, SUBSCRIPTIONS, bytes32(0), 1);
        bytes memory signature = _sign(sessionKeyPrivate, router.payDigest(payment));

        vm.expectRevert(ZeroDecisionHash.selector);
        router.pay(payment, signature);
    }

    function test_revoke_stopsSession() public {
        _grantSession(
            60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days)
        );

        vm.prank(owner);
        router.revokeSession(sessionKey);

        PhilaePayRouter.Pay memory payment =
            _newPay(sessionKey, payout, 10_000, SUBSCRIPTIONS, keccak256("decision"), 1);
        bytes memory signature = _sign(sessionKeyPrivate, router.payDigest(payment));

        vm.expectRevert(abi.encodeWithSelector(SessionInactive.selector, owner, sessionKey));
        router.pay(payment, signature);
    }

    // ─── Merchant and payout ───

    function test_sessionPay_rejectsMerchantNotInSession() public {
        address merchantTwoOwner = makeAddr("merchantTwoOwner");
        address payoutTwoAddress = makeAddr("payoutTwoAddress");

        vm.prank(merchantTwoOwner);
        registry.register(
            keccak256("pubkey-two"),
            "https://example.test/merchants/2.json",
            SUBSCRIPTIONS,
            MASK_SUBSCRIPTIONS_AND_UTILITIES,
            payoutTwoAddress
        );

        _grantSession(
            60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days)
        );

        PhilaePayRouter.Pay memory payment =
            _newPay(sessionKey, payoutTwoAddress, 10_000, SUBSCRIPTIONS, keccak256("decision"), 1);
        payment.merchantId = 2;
        payment.receiptDigest = router.receiptDigestFor(payment);
        bytes memory signature = _sign(sessionKeyPrivate, router.payDigest(payment));

        vm.expectRevert(abi.encodeWithSelector(MerchantNotAllowed.selector, owner, sessionKey, 2));
        router.pay(payment, signature);
    }

    function test_payoutPinnedAtGrant() public {
        _grantSession(
            60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days)
        );

        vm.prank(merchantOwner);
        registry.update(
            MERCHANT_ID,
            keccak256("pubkey"),
            "https://example.test/merchants/1.json",
            SUBSCRIPTIONS,
            MASK_SUBSCRIPTIONS_AND_UTILITIES,
            payoutTwo
        );

        PhilaePayRouter.Pay memory payment =
            _newPay(sessionKey, payoutTwo, 10_000, SUBSCRIPTIONS, keccak256("decision"), 1);
        bytes memory signature = _sign(sessionKeyPrivate, router.payDigest(payment));

        vm.expectRevert(abi.encodeWithSelector(PinnedPayoutMismatch.selector, MERCHANT_ID, payoutTwo, payout));
        router.pay(payment, signature);

        vm.prank(owner);
        router.revokeSession(sessionKey);
        _grantSession(
            60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days)
        );

        router.pay(payment, signature);
        assertEq(token.balanceOf(payoutTwo), 10_000, "new payout after re-grant");
    }

    function test_tooManyMerchants() public {
        uint256[] memory ids = new uint256[](11);
        for (uint256 i; i < ids.length; i++) {
            ids[i] = MERCHANT_ID;
        }

        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(TooManyMerchants.selector, 11, 10));
        router.setSession(
            sessionKey,
            AGENT_ID,
            60_000,
            100_000,
            300_000,
            MASK_SUBSCRIPTIONS,
            uint64(block.timestamp + 30 days),
            ids
        );
    }

    function test_regrantAfterExpiry() public {
        _grantSession(
            60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 1 hours)
        );

        vm.warp(block.timestamp + 2 hours);

        _grantSession(
            60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days)
        );

        PhilaePayRouter.Session memory session = router.sessions(owner, sessionKey);
        assertTrue(session.active, "session active after re-grant");
    }

    function test_sessionMerchantsView() public {
        _grantSession(
            60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days)
        );

        uint256[] memory ids = router.sessionMerchants(owner, sessionKey);

        assertEq(ids.length, 1, "one merchant");
        assertEq(ids[0], MERCHANT_ID, "merchant id");
    }

    // ─── Owner payment ───

    function test_ownerPay_withoutSession() public {
        PhilaePayRouter.Pay memory payment = _newPay(owner, payout, AMOUNT, SUBSCRIPTIONS, bytes32(0), 1);
        router.pay(payment, _sign(ownerKey, router.payDigest(payment)));

        assertEq(token.balanceOf(payout), AMOUNT, "owner payment lands");
        assertEq(token.balanceOf(address(router)), 0, "router takes no custody");
    }

    function test_ownerSmartWallet1271() public {
        MockSmartWallet wallet = new MockSmartWallet();
        token.mint(address(wallet), 1_000_000);

        vm.prank(address(wallet));
        token.approve(address(router), type(uint256).max);

        PhilaePayRouter.Pay memory payment = PhilaePayRouter.Pay({
            account: address(wallet),
            signer: address(wallet),
            merchantId: MERCHANT_ID,
            to: payout,
            amount: AMOUNT,
            category: SUBSCRIPTIONS,
            itemsHash: keccak256("items"),
            issuedAt: uint64(block.timestamp),
            receiptDigest: bytes32(0),
            decisionHash: bytes32(0),
            nonce: 1,
            deadline: uint64(block.timestamp + 1 hours)
        });
        payment.receiptDigest = router.receiptDigestFor(payment);

        router.pay(payment, hex"00");

        assertEq(token.balanceOf(payout), AMOUNT, "smart wallet pays");
    }

    // ─── Session by signature ───

    function _grantBySig(uint256 nonce, uint64 deadline)
        internal
        returns (PhilaePayRouter.SessionGrant memory grant, uint256[] memory ids)
    {
        ids = _merchantIds(MERCHANT_ID);
        grant = PhilaePayRouter.SessionGrant({
            account: owner,
            key: sessionKey,
            agentId: AGENT_ID,
            perPaymentCap: 60_000,
            dailyCap: 100_000,
            totalCap: 300_000,
            categoryMask: MASK_SUBSCRIPTIONS_AND_UTILITIES,
            expiresAt: uint64(block.timestamp + 30 days),
            nonce: nonce,
            deadline: deadline,
            merchantIdsHash: keccak256(abi.encode(ids))
        });
    }

    function test_setSessionBySig() public {
        (PhilaePayRouter.SessionGrant memory grant, uint256[] memory ids) =
            _grantBySig(1, uint64(block.timestamp + 1 hours));

        router.setSessionBySig(grant, ids, _sign(ownerKey, router.sessionGrantDigest(grant)));

        _payAsSession(AMOUNT, SUBSCRIPTIONS, keccak256("decision"), 1);
        assertEq(token.balanceOf(payout), AMOUNT, "session by signature pays");
    }

    function test_setSessionBySig_rejectsReplay() public {
        (PhilaePayRouter.SessionGrant memory grant, uint256[] memory ids) =
            _grantBySig(1, uint64(block.timestamp + 1 hours));
        bytes memory signature = _sign(ownerKey, router.sessionGrantDigest(grant));

        router.setSessionBySig(grant, ids, signature);

        vm.expectRevert(abi.encodeWithSelector(SessionNonceUsed.selector, owner, 1));
        router.setSessionBySig(grant, ids, signature);
    }

    function test_setSessionBySig_rejectsExpired() public {
        vm.warp(1_000_000);
        uint64 deadline = uint64(block.timestamp - 1);
        (PhilaePayRouter.SessionGrant memory grant, uint256[] memory ids) = _grantBySig(1, deadline);
        bytes memory signature = _sign(ownerKey, router.sessionGrantDigest(grant));

        vm.expectRevert(abi.encodeWithSelector(SessionGrantExpired.selector, deadline, block.timestamp));
        router.setSessionBySig(grant, ids, signature);
    }

    function test_revokeSessionBySig() public {
        _grantSession(
            60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days)
        );

        PhilaePayRouter.SessionRevoke memory revoke = PhilaePayRouter.SessionRevoke({
            account: owner,
            key: sessionKey,
            nonce: 2,
            deadline: uint64(block.timestamp + 1 hours)
        });

        router.revokeSessionBySig(revoke, _sign(ownerKey, router.sessionRevokeDigest(revoke)));

        PhilaePayRouter.Pay memory payment =
            _newPay(sessionKey, payout, 10_000, SUBSCRIPTIONS, keccak256("decision"), 1);
        bytes memory signature = _sign(sessionKeyPrivate, router.payDigest(payment));

        vm.expectRevert(abi.encodeWithSelector(SessionInactive.selector, owner, sessionKey));
        router.pay(payment, signature);
    }

    // ─── Permit and digest ───

    function test_payWithPermitFrontRun() public {
        vm.prank(owner);
        token.approve(address(router), 0);

        PhilaePayRouter.Permit memory permit = _ownerPermit(100_000);

        token.permit(owner, address(router), permit.value, permit.deadline, permit.v, permit.r, permit.s);

        PhilaePayRouter.Pay memory payment = _newPay(owner, payout, AMOUNT, SUBSCRIPTIONS, bytes32(0), 1);
        bytes memory signature = _sign(ownerKey, router.payDigest(payment));

        router.payWithPermit(payment, signature, permit);

        assertEq(token.balanceOf(payout), AMOUNT, "front-run permit still pays");
    }

    function test_receiptDigestChangesWithFields() public {
        PhilaePayRouter.Pay memory payment = _newPay(owner, payout, AMOUNT, SUBSCRIPTIONS, bytes32(0), 1);
        bytes32 original = router.receiptDigestFor(payment);

        payment.amount = AMOUNT + 1;
        bytes32 changedAmount = router.receiptDigestFor(payment);
        assertTrue(original != changedAmount, "amount changes digest");

        payment.amount = AMOUNT;
        payment.category = UTILITIES;
        bytes32 changedCategory = router.receiptDigestFor(payment);
        assertTrue(original != changedCategory, "category changes digest");
    }

    function test_receiptDigestDomainSeparation() public {
        PhilaePayRouter secondRouter = new PhilaePayRouter(IERC20(address(token)), registry);
        PhilaePayRouter.Pay memory payment = _newPay(owner, payout, AMOUNT, SUBSCRIPTIONS, bytes32(0), 1);

        assertTrue(
            router.receiptDigestFor(payment) != secondRouter.receiptDigestFor(payment),
            "router address separates the digest"
        );
    }

    function test_pay_rejectsDigestMismatch() public {
        PhilaePayRouter.Pay memory payment = _newPay(owner, payout, AMOUNT, SUBSCRIPTIONS, bytes32(0), 1);
        payment.receiptDigest = bytes32(uint256(1));
        bytes memory signature = _sign(ownerKey, router.payDigest(payment));
        bytes32 expected = router.receiptDigestFor(payment);

        vm.expectRevert(abi.encodeWithSelector(DigestMismatch.selector, bytes32(uint256(1)), expected));
        router.pay(payment, signature);
    }

    function test_pay_rejectsReplayNonce() public {
        PhilaePayRouter.Pay memory payment = _newPay(owner, payout, AMOUNT, SUBSCRIPTIONS, bytes32(0), 1);
        bytes memory signature = _sign(ownerKey, router.payDigest(payment));

        router.pay(payment, signature);

        vm.expectRevert(abi.encodeWithSelector(NonceUsed.selector, owner, 1));
        router.pay(payment, signature);
    }

    function test_routerHoldsNoFundsAfterViewsAndSession() public {
        _grantSession(
            60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days)
        );
        router.sessions(owner, sessionKey);
        router.sessionMerchants(owner, sessionKey);

        vm.prank(owner);
        router.revokeSession(sessionKey);

        assertEq(token.balanceOf(address(router)), 0, "router holds nothing");
    }
}
