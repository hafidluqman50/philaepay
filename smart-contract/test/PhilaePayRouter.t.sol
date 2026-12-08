// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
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
    NonceUsed,
    NotAuthorizedSigner,
    NotAnAccount,
    PayoutNotSmartAccount
} from "../src/PhilaePayRouter.sol";
import {IMLDSAVerifier} from "../src/accounts/MLDSAVerifier.sol";
import {IPhilaeAccount} from "../src/accounts/PhilaeAccount.sol";
import {MerchantRegistry} from "../src/MerchantRegistry.sol";
import {MockUSD8} from "../src/mocks/MockUSD8.sol";

/// @dev Test double. Real ML-DSA-65 verification is proven in
///      test/accounts/PhilaeAccount.t.sol against a dilithium-py signature.
///      Here it only answers "was this exact (key, digest, signature)
///      authorized", so router logic can be exercised deterministically.
contract StubVerifier is IMLDSAVerifier {
    mapping(bytes32 fingerprint => bool) public accepted;

    function allow(bytes calldata publicKey, bytes32 digest, bytes calldata signature) external {
        accepted[keccak256(abi.encode(publicKey, digest, signature))] = true;
    }

    function verify(bytes calldata publicKey, bytes32 message, bytes calldata signature)
        external
        view
        returns (bool)
    {
        return accepted[keccak256(abi.encode(publicKey, message, signature))];
    }
}

contract StubAccount is IPhilaeAccount {
    bytes4 private constant MAGIC = 0x1626ba7e;
    bytes4 private constant INVALID = 0xffffffff;
    bytes32 public immutable override PK_HASH;
    StubVerifier public immutable VERIFIER;

    constructor(StubVerifier verifier, bytes32 pkHash) {
        VERIFIER = verifier;
        PK_HASH = pkHash;
    }

    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4) {
        (bytes memory publicKey, bytes memory inner) = abi.decode(signature, (bytes, bytes));
        if (keccak256(publicKey) != PK_HASH) return INVALID;

        return VERIFIER.verify(publicKey, hash, inner) ? MAGIC : INVALID;
    }
}

contract PhilaePayRouterTest is Test {
    uint8 private constant SUBSCRIPTIONS = 1;
    uint8 private constant UTILITIES = 4;
    uint32 private constant MASK_SUBSCRIPTIONS = uint32(1) << SUBSCRIPTIONS;
    uint32 private constant MASK_SUBSCRIPTIONS_AND_UTILITIES =
        (uint32(1) << SUBSCRIPTIONS) | (uint32(1) << UTILITIES);
    bytes32 private constant AGENT_ID = keccak256("philae-agent");

    MockUSD8 private token;
    MerchantRegistry private registry;
    StubVerifier private verifier;
    PhilaePayRouter private router;
    StubAccount private account;

    bytes private ownerPublicKey;
    bytes private agentPublicKey;
    bytes32 private ownerKeyHash;
    bytes32 private agentKeyHash;

    address private payout;
    address private payoutTwo;
    StubAccount private payoutAccount;
    StubAccount private payoutAccountTwo;
    uint256 private merchantId;

    function setUp() public {
        // A payout must be a smart account: the router refuses an EOA payout.
        payoutAccount = new StubAccount(new StubVerifier(), keccak256("payout-key"));
        payoutAccountTwo = new StubAccount(new StubVerifier(), keccak256("payout-key-two"));
        payout = address(payoutAccount);
        payoutTwo = address(payoutAccountTwo);

        ownerPublicKey = abi.encodePacked(keccak256("owner-public-key"));
        agentPublicKey = abi.encodePacked(keccak256("agent-public-key"));
        ownerKeyHash = keccak256(ownerPublicKey);
        agentKeyHash = keccak256(agentPublicKey);

        token = new MockUSD8();
        registry = new MerchantRegistry();
        verifier = new StubVerifier();
        router = new PhilaePayRouter(IERC20(address(token)), registry, verifier);
        account = new StubAccount(verifier, ownerKeyHash);

        merchantId = registry.register(
            keccak256("pubkey"),
            "https://example.test/merchants/1.json",
            SUBSCRIPTIONS,
            MASK_SUBSCRIPTIONS_AND_UTILITIES,
            payout
        );

        token.mint(address(account), 1_000_000_000);
        vm.prank(address(account));
        token.approve(address(router), type(uint256).max);
    }

    // ─── Helpers ───

    function _merchantIds(uint256 id) internal pure returns (uint256[] memory ids) {
        ids = new uint256[](1);
        ids[0] = id;
    }

    /// @dev Authorizes the exact (key, digest) pair with the stub verifier and
    ///      returns the signature blob the router expects.
    function _signatureFor(bytes memory publicKey, bytes32 digest) internal returns (bytes memory) {
        bytes memory inner = abi.encodePacked(digest, keccak256(publicKey));
        verifier.allow(publicKey, digest, inner);

        return abi.encode(publicKey, inner);
    }

    function _grantSession(
        uint128 perPaymentCap,
        uint128 dailyCap,
        uint128 totalCap,
        uint32 categoryMask,
        uint64 expiresAt
    ) internal {
        vm.prank(address(account));
        router.setSession(
            agentKeyHash,
            AGENT_ID,
            perPaymentCap,
            dailyCap,
            totalCap,
            categoryMask,
            expiresAt,
            _merchantIds(merchantId)
        );
    }

    function _newPay(
        bytes32 signerKeyHash,
        address to,
        uint256 amount,
        uint8 category,
        bytes32 decisionHash,
        uint256 nonce
    ) internal view returns (PhilaePayRouter.Pay memory payment) {
        payment = PhilaePayRouter.Pay({
            account: address(account),
            signer: signerKeyHash,
            merchantId: merchantId,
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
            _newPay(agentKeyHash, payout, amount, category, decisionHash, nonce);
        router.pay(payment, _signatureFor(agentPublicKey, router.payDigest(payment)));
    }

    function _payAsOwner(uint256 amount, bytes32 decisionHash, uint256 nonce) internal {
        PhilaePayRouter.Pay memory payment =
            _newPay(ownerKeyHash, payout, amount, SUBSCRIPTIONS, decisionHash, nonce);
        router.pay(payment, _signatureFor(ownerPublicKey, router.payDigest(payment)));
    }

    // ─── Session payment ───

    function test_sessionPay_transfersAndCaps() public {
        _grantSession(60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days));

        uint256 before = token.balanceOf(payout);
        _payAsSession(40_000, SUBSCRIPTIONS, keccak256("decision-1"), 1);

        assertEq(token.balanceOf(payout) - before, 40_000);
        assertEq(token.balanceOf(address(router)), 0);
    }

    function test_sessionPay_rejectsAbovePerPaymentCap() public {
        _grantSession(30_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days));

        PhilaePayRouter.Pay memory payment =
            _newPay(agentKeyHash, payout, 40_000, SUBSCRIPTIONS, keccak256("d"), 1);
        bytes memory signature = _signatureFor(agentPublicKey, router.payDigest(payment));

        vm.expectRevert(abi.encodeWithSelector(AmountAboveSessionCap.selector, 40_000, 30_000));
        router.pay(payment, signature);
    }

    function test_sessionPay_rejectsAboveDailyCap() public {
        _grantSession(60_000, 70_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days));

        _payAsSession(40_000, SUBSCRIPTIONS, keccak256("d1"), 1);

        PhilaePayRouter.Pay memory payment =
            _newPay(agentKeyHash, payout, 40_000, SUBSCRIPTIONS, keccak256("d2"), 2);
        bytes memory signature = _signatureFor(agentPublicKey, router.payDigest(payment));

        vm.expectRevert(abi.encodeWithSelector(DailyCapExceeded.selector, 40_000, 70_000, 40_000));
        router.pay(payment, signature);
    }

    function test_sessionPay_rejectsAboveTotalCap() public {
        _grantSession(60_000, 200_000, 70_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days));

        _payAsSession(40_000, SUBSCRIPTIONS, keccak256("d1"), 1);

        PhilaePayRouter.Pay memory payment =
            _newPay(agentKeyHash, payout, 40_000, SUBSCRIPTIONS, keccak256("d2"), 2);
        bytes memory signature = _signatureFor(agentPublicKey, router.payDigest(payment));

        vm.expectRevert(abi.encodeWithSelector(TotalCapExceeded.selector, 40_000, 70_000, 40_000));
        router.pay(payment, signature);
    }

    function test_sessionPay_rejectsCategory() public {
        _grantSession(60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS, uint64(block.timestamp + 30 days));

        PhilaePayRouter.Pay memory payment =
            _newPay(agentKeyHash, payout, 40_000, UTILITIES, keccak256("d"), 1);
        bytes memory signature = _signatureFor(agentPublicKey, router.payDigest(payment));

        vm.expectRevert(
            abi.encodeWithSelector(
                CategoryNotAllowed.selector, address(account), agentKeyHash, UTILITIES, MASK_SUBSCRIPTIONS
            )
        );
        router.pay(payment, signature);
    }

    function test_sessionPay_rejectsExpiredSession() public {
        _grantSession(60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 1 days));

        vm.warp(block.timestamp + 2 days);

        PhilaePayRouter.Pay memory payment =
            _newPay(agentKeyHash, payout, 40_000, SUBSCRIPTIONS, keccak256("d"), 1);
        bytes memory signature = _signatureFor(agentPublicKey, router.payDigest(payment));

        vm.expectRevert(
            abi.encodeWithSelector(
                SessionExpired.selector, address(account), agentKeyHash, uint64(block.timestamp - 1 days)
            )
        );
        router.pay(payment, signature);
    }

    function test_sessionPay_rejectsZeroDecisionHash() public {
        _grantSession(60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days));

        PhilaePayRouter.Pay memory payment =
            _newPay(agentKeyHash, payout, 40_000, SUBSCRIPTIONS, bytes32(0), 1);
        bytes memory signature = _signatureFor(agentPublicKey, router.payDigest(payment));

        vm.expectRevert(ZeroDecisionHash.selector);
        router.pay(payment, signature);
    }

    function test_revoke_stopsSession() public {
        _grantSession(60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days));

        vm.prank(address(account));
        router.revokeSession(agentKeyHash);

        PhilaePayRouter.Pay memory payment =
            _newPay(agentKeyHash, payout, 40_000, SUBSCRIPTIONS, keccak256("d"), 1);
        bytes memory signature = _signatureFor(agentPublicKey, router.payDigest(payment));

        vm.expectRevert(abi.encodeWithSelector(SessionInactive.selector, address(account), agentKeyHash));
        router.pay(payment, signature);
    }

    function test_sessionPay_rejectsMerchantNotInSession() public {
        uint256 otherId = registry.register(
            keccak256("pubkey-2"),
            "https://example.test/merchants/2.json",
            SUBSCRIPTIONS,
            MASK_SUBSCRIPTIONS,
            payoutTwo
        );
        _grantSession(60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days));

        PhilaePayRouter.Pay memory payment =
            _newPay(agentKeyHash, payoutTwo, 40_000, SUBSCRIPTIONS, keccak256("d"), 1);
        payment.merchantId = otherId;
        payment.receiptDigest = router.receiptDigestFor(payment);
        bytes memory signature = _signatureFor(agentPublicKey, router.payDigest(payment));

        vm.expectRevert(abi.encodeWithSelector(MerchantNotAllowed.selector, address(account), agentKeyHash, otherId));
        router.pay(payment, signature);
    }

    function test_payoutPinnedAtGrant() public {
        _grantSession(60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days));

        // The merchant moves its payout after the grant. The session stays pinned
        // to the payout the owner approved.
        registry.update(
            merchantId,
            keccak256("pubkey"),
            "https://example.test/merchants/1.json",
            SUBSCRIPTIONS,
            MASK_SUBSCRIPTIONS_AND_UTILITIES,
            payoutTwo
        );

        PhilaePayRouter.Pay memory payment =
            _newPay(agentKeyHash, payoutTwo, 40_000, SUBSCRIPTIONS, keccak256("d"), 1);
        bytes memory signature = _signatureFor(agentPublicKey, router.payDigest(payment));

        vm.expectRevert(abi.encodeWithSelector(PinnedPayoutMismatch.selector, merchantId, payoutTwo, payout));
        router.pay(payment, signature);
    }

    function test_tooManyMerchants() public {
        uint256[] memory ids = new uint256[](11);
        for (uint256 i; i < 11; i++) {
            ids[i] = merchantId;
        }

        vm.prank(address(account));
        vm.expectRevert(abi.encodeWithSelector(TooManyMerchants.selector, 11, 10));
        router.setSession(
            agentKeyHash,
            AGENT_ID,
            1,
            1,
            1,
            MASK_SUBSCRIPTIONS_AND_UTILITIES,
            uint64(block.timestamp + 1 days),
            ids
        );
    }

    function test_regrantAfterExpiry() public {
        _grantSession(60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 1 days));
        vm.warp(block.timestamp + 2 days);
        _grantSession(70_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days));

        PhilaePayRouter.Session memory session = router.sessions(address(account), agentKeyHash);
        assertEq(session.perPaymentCap, 70_000);
    }

    function test_sessionMerchantsView() public {
        _grantSession(60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days));

        uint256[] memory ids = router.sessionMerchants(address(account), agentKeyHash);
        assertEq(ids.length, 1);
        assertEq(ids[0], merchantId);
    }

    // ─── Owner payment ───

    function test_ownerPay_withoutSession() public {
        uint256 before = token.balanceOf(payout);
        _payAsOwner(40_000, bytes32(0), 1);

        assertEq(token.balanceOf(payout) - before, 40_000);
    }

    function test_ownerPay_rejectsWrongKey() public {
        PhilaePayRouter.Pay memory payment = _newPay(ownerKeyHash, payout, 40_000, SUBSCRIPTIONS, bytes32(0), 1);

        // signed by the agent key, not the owner
        bytes memory signature = _signatureFor(agentPublicKey, router.payDigest(payment));

        vm.expectRevert(abi.encodeWithSelector(NotAuthorizedSigner.selector, ownerKeyHash));
        router.pay(payment, signature);
    }

    function test_pay_rejectsNonAccount() public {
        PhilaePayRouter.Pay memory payment = _newPay(ownerKeyHash, payout, 40_000, SUBSCRIPTIONS, bytes32(0), 1);
        payment.account = makeAddr("eoa");

        vm.expectRevert(abi.encodeWithSelector(NotAnAccount.selector, payment.account));
        router.pay(payment, hex"");
    }

    // ─── Grant / revoke by signature ───

    function _grantStruct(uint256 nonce, uint64 deadline, uint256[] memory ids)
        internal
        view
        returns (PhilaePayRouter.SessionGrant memory)
    {
        return PhilaePayRouter.SessionGrant({
            account: address(account),
            key: agentKeyHash,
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
        uint256[] memory ids = _merchantIds(merchantId);
        PhilaePayRouter.SessionGrant memory grant = _grantStruct(1, uint64(block.timestamp + 1 hours), ids);
        bytes memory signature = _signatureFor(ownerPublicKey, router.sessionGrantDigest(grant));

        router.setSessionBySig(grant, ids, signature);

        PhilaePayRouter.Session memory session = router.sessions(address(account), agentKeyHash);
        assertEq(session.perPaymentCap, 60_000);
    }

    function test_setSessionBySig_rejectsReplay() public {
        uint256[] memory ids = _merchantIds(merchantId);
        PhilaePayRouter.SessionGrant memory grant = _grantStruct(1, uint64(block.timestamp + 1 hours), ids);
        bytes memory signature = _signatureFor(ownerPublicKey, router.sessionGrantDigest(grant));

        router.setSessionBySig(grant, ids, signature);

        vm.expectRevert(abi.encodeWithSelector(SessionNonceUsed.selector, address(account), 1));
        router.setSessionBySig(grant, ids, signature);
    }

    function test_setSessionBySig_rejectsExpired() public {
        uint256[] memory ids = _merchantIds(merchantId);
        PhilaePayRouter.SessionGrant memory grant = _grantStruct(1, uint64(block.timestamp - 1), ids);
        bytes memory signature = _signatureFor(ownerPublicKey, router.sessionGrantDigest(grant));

        vm.expectRevert(
            abi.encodeWithSelector(SessionGrantExpired.selector, uint64(block.timestamp - 1), block.timestamp)
        );
        router.setSessionBySig(grant, ids, signature);
    }

    function test_revokeSessionBySig() public {
        _grantSession(60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days));

        PhilaePayRouter.SessionRevoke memory revoke = PhilaePayRouter.SessionRevoke({
            account: address(account),
            key: agentKeyHash,
            nonce: 9,
            deadline: uint64(block.timestamp + 1 hours)
        });
        bytes memory signature = _signatureFor(ownerPublicKey, router.sessionRevokeDigest(revoke));

        router.revokeSessionBySig(revoke, signature);

        PhilaePayRouter.Session memory session = router.sessions(address(account), agentKeyHash);
        assertFalse(session.active);
    }

    function test_pay_rejectsEoaPayout() public {
        address eoa = makeAddr("eoa-payout");
        uint256 id = registry.register(keccak256("pubkey-eoa"), "https://example.test/eoa.json", SUBSCRIPTIONS, MASK_SUBSCRIPTIONS, eoa);

        PhilaePayRouter.Pay memory payment = _newPay(ownerKeyHash, eoa, 40_000, SUBSCRIPTIONS, bytes32(0), 1);
        payment.merchantId = id;
        payment.receiptDigest = router.receiptDigestFor(payment);
        bytes memory signature = _signatureFor(ownerPublicKey, router.payDigest(payment));

        vm.expectRevert(abi.encodeWithSelector(PayoutNotSmartAccount.selector, eoa));
        router.pay(payment, signature);
    }

    // ─── Digests and replay ───

    function test_receiptDigestChangesWithFields() public {
        PhilaePayRouter.Pay memory payment = _newPay(ownerKeyHash, payout, 40_000, SUBSCRIPTIONS, bytes32(0), 1);
        bytes32 first = router.receiptDigestFor(payment);
        payment.amount = 40_001;
        assertTrue(first != router.receiptDigestFor(payment));
    }

    function test_pay_rejectsDigestMismatch() public {
        PhilaePayRouter.Pay memory payment = _newPay(ownerKeyHash, payout, 40_000, SUBSCRIPTIONS, bytes32(0), 1);
        payment.receiptDigest = keccak256("wrong");
        // authorize the mutated struct: authorization passes, the receipt check is what must fail
        bytes memory signature = _signatureFor(ownerPublicKey, router.payDigest(payment));

        vm.expectRevert(
            abi.encodeWithSelector(DigestMismatch.selector, payment.receiptDigest, router.receiptDigestFor(payment))
        );
        router.pay(payment, signature);
    }

    function test_pay_rejectsReplayNonce() public {
        _payAsOwner(40_000, bytes32(0), 7);

        PhilaePayRouter.Pay memory payment = _newPay(ownerKeyHash, payout, 40_000, SUBSCRIPTIONS, bytes32(0), 7);
        bytes memory signature = _signatureFor(ownerPublicKey, router.payDigest(payment));

        vm.expectRevert(abi.encodeWithSelector(NonceUsed.selector, ownerKeyHash, 7));
        router.pay(payment, signature);
    }

    function test_routerHoldsNoFundsAfterViewsAndSession() public {
        _grantSession(60_000, 100_000, 300_000, MASK_SUBSCRIPTIONS_AND_UTILITIES, uint64(block.timestamp + 30 days));
        _payAsSession(40_000, SUBSCRIPTIONS, keccak256("d"), 1);
        router.sessions(address(account), agentKeyHash);
        router.sessionMerchants(address(account), agentKeyHash);

        assertEq(token.balanceOf(address(router)), 0);
    }
}
