// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {MerchantRegistry} from "./MerchantRegistry.sol";
import {IMLDSAVerifier} from "./accounts/MLDSAVerifier.sol";
import {IPhilaeAccount} from "./accounts/PhilaeAccount.sol";

error ZeroAddress();
error ZeroAgentId();
error ZeroAmount();
error ZeroDecisionHash();
error EmptyCategoryMask();
error InvalidSessionConfig();
error TooManyMerchants(uint256 count, uint256 max);
error SessionActive(address account, bytes32 key);
error SessionInactive(address account, bytes32 key);
error SessionExpired(address account, bytes32 key, uint64 expiresAt);
error SessionGrantExpired(uint64 deadline, uint256 nowTimestamp);
error MerchantInactive(uint256 merchantId);
error MerchantNotAllowed(address account, bytes32 key, uint256 merchantId);
error MerchantPayoutMismatch(uint256 merchantId, address to, address payout);
error PinnedPayoutMismatch(uint256 merchantId, address to, address pinned);
error MerchantCategoryNotAllowed(uint256 merchantId, uint8 category, uint32 mask);
error CategoryNotAllowed(address account, bytes32 key, uint8 category, uint32 mask);
error AmountAboveSessionCap(uint256 amount, uint128 perPaymentCap);
error DailyCapExceeded(uint128 spentToday, uint128 dailyCap, uint256 amount);
error TotalCapExceeded(uint128 spentTotal, uint128 totalCap, uint256 amount);
error NonceUsed(bytes32 signer, uint256 nonce);
error SessionNonceUsed(address account, uint256 nonce);
error PaymentExpired(uint64 deadline, uint256 nowTimestamp);
error InvalidSessionSignature(address account);
error NotAuthorizedSigner(bytes32 signer);
error InsufficientAllowance(uint256 available, uint256 required);
error DigestMismatch(bytes32 provided, bytes32 expected);
error NotAnAccount(address account);
error PayoutNotSmartAccount(address payout);

/// @notice Authorizes payments with ML-DSA-65 only. There is no ECDSA path.
/// @dev The owner is the account contract, which verifies ML-DSA through ERC-1271.
///      An agent is a separate ML-DSA key the account grants a capped, expiring
///      session to, identified by `keccak256(publicKey)`. The owner signs the grant
///      once; the agent signs every payment against it.
contract PhilaePayRouter is EIP712, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 private constant MAX_MERCHANTS = 10;
    bytes4 private constant ERC1271_MAGIC = 0x1626ba7e;

    bytes32 private constant PAY_TYPEHASH = keccak256(
        "Pay(address account,bytes32 signer,uint256 merchantId,address to,uint256 amount,uint8 category,bytes32 itemsHash,uint64 issuedAt,bytes32 receiptDigest,bytes32 decisionHash,uint256 nonce,uint64 deadline)"
    );

    bytes32 private constant SESSION_GRANT_TYPEHASH = keccak256(
        "SessionGrant(address account,bytes32 key,bytes32 agentId,uint128 perPaymentCap,uint128 dailyCap,uint128 totalCap,uint32 categoryMask,uint64 expiresAt,uint256 nonce,uint64 deadline,bytes32 merchantIdsHash)"
    );

    bytes32 private constant SESSION_REVOKE_TYPEHASH =
        keccak256("SessionRevoke(address account,bytes32 key,uint256 nonce,uint64 deadline)");

    bytes32 private constant RECEIPT_TYPEHASH = keccak256(
        "PhilaePay.Receipt.v1(uint256 chainId,address router,uint256 merchantId,address account,address to,uint256 amount,uint8 category,bytes32 itemsHash,uint64 issuedAt)"
    );

    struct Session {
        bytes32 agentId;
        uint128 perPaymentCap;
        uint128 dailyCap;
        uint128 totalCap;
        uint128 spentTotal;
        uint32 categoryMask;
        uint64 expiresAt;
        uint64 day;
        uint128 spentToday;
        bool active;
        uint256[] merchantIds;
    }

    struct SessionConfig {
        bytes32 key;
        bytes32 agentId;
        uint128 perPaymentCap;
        uint128 dailyCap;
        uint128 totalCap;
        uint32 categoryMask;
        uint64 expiresAt;
    }

    struct Pay {
        address account;
        bytes32 signer;
        uint256 merchantId;
        address to;
        uint256 amount;
        uint8 category;
        bytes32 itemsHash;
        uint64 issuedAt;
        bytes32 receiptDigest;
        bytes32 decisionHash;
        uint256 nonce;
        uint64 deadline;
    }

    struct SessionGrant {
        address account;
        bytes32 key;
        bytes32 agentId;
        uint128 perPaymentCap;
        uint128 dailyCap;
        uint128 totalCap;
        uint32 categoryMask;
        uint64 expiresAt;
        uint256 nonce;
        uint64 deadline;
        bytes32 merchantIdsHash;
    }

    struct SessionRevoke {
        address account;
        bytes32 key;
        uint256 nonce;
        uint64 deadline;
    }

    IERC20 public immutable asset;
    MerchantRegistry public immutable registry;
    IMLDSAVerifier public immutable verifier;

    mapping(address account => mapping(bytes32 key => Session)) private _sessions;
    mapping(address account => mapping(bytes32 key => mapping(uint256 merchantId => bool))) public
        sessionMerchant;
    mapping(address account => mapping(bytes32 key => mapping(uint256 merchantId => address))) public
        sessionPayout;
    mapping(bytes32 signer => mapping(uint256 nonce => bool)) public usedNonce;
    mapping(address account => mapping(uint256 nonce => bool)) public usedSessionNonce;

    event SessionSet(
        address indexed account,
        bytes32 indexed key,
        bytes32 indexed agentId,
        uint128 perPaymentCap,
        uint128 dailyCap,
        uint128 totalCap,
        uint32 categoryMask,
        uint64 expiresAt
    );
    event SessionRevoked(address indexed account, bytes32 indexed key);
    event ReceiptPaid(
        address indexed account,
        bytes32 indexed signer,
        bytes32 indexed agentId,
        uint256 merchantId,
        address to,
        uint256 amount,
        uint8 category,
        bytes32 receiptDigest,
        bytes32 decisionHash
    );

    constructor(IERC20 asset_, MerchantRegistry registry_, IMLDSAVerifier verifier_)
        EIP712("PhilaePay", "2")
    {
        if (address(asset_) == address(0)) revert ZeroAddress();
        if (address(registry_) == address(0)) revert ZeroAddress();
        if (address(verifier_) == address(0)) revert ZeroAddress();

        asset = asset_;
        registry = registry_;
        verifier = verifier_;
    }

    // ─── Session ───

    /// @notice Called by the account itself, through `PhilaeAccount.execute`.
    function setSession(
        bytes32 key,
        bytes32 agentId,
        uint128 perPaymentCap,
        uint128 dailyCap,
        uint128 totalCap,
        uint32 categoryMask,
        uint64 expiresAt,
        uint256[] calldata merchantIds
    ) external {
        _setSession(
            msg.sender,
            SessionConfig({
                key: key,
                agentId: agentId,
                perPaymentCap: perPaymentCap,
                dailyCap: dailyCap,
                totalCap: totalCap,
                categoryMask: categoryMask,
                expiresAt: expiresAt
            }),
            merchantIds
        );
    }

    /// @notice The owner grants an agent session with one ML-DSA signature.
    function setSessionBySig(
        SessionGrant calldata grant,
        uint256[] calldata merchantIds,
        bytes calldata signature
    ) external {
        if (uint256(grant.deadline) < block.timestamp) {
            revert SessionGrantExpired(grant.deadline, block.timestamp);
        }
        if (usedSessionNonce[grant.account][grant.nonce]) revert SessionNonceUsed(grant.account, grant.nonce);

        bytes32 expectedHash = keccak256(abi.encode(merchantIds));
        if (grant.merchantIdsHash != expectedHash) revert DigestMismatch(grant.merchantIdsHash, expectedHash);

        bytes32 digest = _hashTypedDataV4(_sessionGrantHash(grant));
        if (!_isValidAccountSignature(grant.account, digest, signature)) {
            revert InvalidSessionSignature(grant.account);
        }

        usedSessionNonce[grant.account][grant.nonce] = true;

        _setSession(
            grant.account,
            SessionConfig({
                key: grant.key,
                agentId: grant.agentId,
                perPaymentCap: grant.perPaymentCap,
                dailyCap: grant.dailyCap,
                totalCap: grant.totalCap,
                categoryMask: grant.categoryMask,
                expiresAt: grant.expiresAt
            }),
            merchantIds
        );
    }

    function revokeSession(bytes32 key) external {
        _revokeSession(msg.sender, key);
    }

    function revokeSessionBySig(SessionRevoke calldata revoke, bytes calldata signature) external {
        if (uint256(revoke.deadline) < block.timestamp) {
            revert SessionGrantExpired(revoke.deadline, block.timestamp);
        }
        if (usedSessionNonce[revoke.account][revoke.nonce]) {
            revert SessionNonceUsed(revoke.account, revoke.nonce);
        }

        bytes32 digest = _hashTypedDataV4(_sessionRevokeHash(revoke));
        if (!_isValidAccountSignature(revoke.account, digest, signature)) {
            revert InvalidSessionSignature(revoke.account);
        }

        usedSessionNonce[revoke.account][revoke.nonce] = true;

        _revokeSession(revoke.account, revoke.key);
    }

    function sessions(address account, bytes32 key) external view returns (Session memory) {
        return _sessions[account][key];
    }

    function sessionMerchants(address account, bytes32 key) external view returns (uint256[] memory) {
        return _sessions[account][key].merchantIds;
    }

    // ─── Payment ───

    function pay(Pay calldata payment, bytes calldata signature) external nonReentrant {
        _pay(payment, signature);
    }

    function receiptDigestFor(Pay calldata payment) public view returns (bytes32) {
        return keccak256(
            abi.encode(
                RECEIPT_TYPEHASH,
                block.chainid,
                address(this),
                payment.merchantId,
                payment.account,
                payment.to,
                payment.amount,
                payment.category,
                payment.itemsHash,
                payment.issuedAt
            )
        );
    }

    function payDigest(Pay calldata payment) external view returns (bytes32) {
        return _hashTypedDataV4(_payHash(payment));
    }

    function sessionGrantDigest(SessionGrant calldata grant) external view returns (bytes32) {
        return _hashTypedDataV4(_sessionGrantHash(grant));
    }

    function sessionRevokeDigest(SessionRevoke calldata revoke) external view returns (bytes32) {
        return _hashTypedDataV4(_sessionRevokeHash(revoke));
    }

    // ─── Internal ───

    function _setSession(address account, SessionConfig memory config, uint256[] calldata merchantIds)
        internal
    {
        if (config.key == bytes32(0)) revert ZeroAddress();
        if (config.agentId == bytes32(0)) revert ZeroAgentId();
        if (config.perPaymentCap == 0 || config.dailyCap == 0 || config.totalCap == 0) {
            revert InvalidSessionConfig();
        }
        if (config.perPaymentCap > config.dailyCap || config.perPaymentCap > config.totalCap) {
            revert InvalidSessionConfig();
        }
        if (config.categoryMask == 0) revert EmptyCategoryMask();
        if (uint256(config.expiresAt) <= block.timestamp) {
            revert SessionGrantExpired(config.expiresAt, block.timestamp);
        }
        if (merchantIds.length == 0) revert InvalidSessionConfig();
        if (merchantIds.length > MAX_MERCHANTS) revert TooManyMerchants(merchantIds.length, MAX_MERCHANTS);

        Session storage session = _sessions[account][config.key];
        if (session.active && uint256(session.expiresAt) >= block.timestamp) {
            revert SessionActive(account, config.key);
        }

        _clearMerchantAllowlist(account, config.key, session);

        session.agentId = config.agentId;
        session.perPaymentCap = config.perPaymentCap;
        session.dailyCap = config.dailyCap;
        session.totalCap = config.totalCap;
        session.spentTotal = 0;
        session.categoryMask = config.categoryMask;
        session.expiresAt = config.expiresAt;
        session.day = uint64(block.timestamp / 1 days);
        session.spentToday = 0;
        session.active = true;

        _applyMerchantAllowlist(account, config.key, session, merchantIds);

        emit SessionSet(
            account,
            config.key,
            config.agentId,
            config.perPaymentCap,
            config.dailyCap,
            config.totalCap,
            config.categoryMask,
            config.expiresAt
        );
    }

    function _clearMerchantAllowlist(address account, bytes32 key, Session storage session) internal {
        for (uint256 i; i < session.merchantIds.length; i++) {
            uint256 merchantId = session.merchantIds[i];
            delete sessionMerchant[account][key][merchantId];
            delete sessionPayout[account][key][merchantId];
        }
        delete session.merchantIds;
    }

    function _applyMerchantAllowlist(
        address account,
        bytes32 key,
        Session storage session,
        uint256[] calldata merchantIds
    ) internal {
        for (uint256 i; i < merchantIds.length; i++) {
            uint256 merchantId = merchantIds[i];
            MerchantRegistry.Merchant memory merchant = registry.merchantOf(merchantId);
            if (!merchant.active) revert MerchantInactive(merchantId);

            session.merchantIds.push(merchantId);
            sessionMerchant[account][key][merchantId] = true;
            sessionPayout[account][key][merchantId] = merchant.payout;
        }
    }

    function _revokeSession(address account, bytes32 key) internal {
        Session storage session = _sessions[account][key];
        if (!session.active) revert SessionInactive(account, key);

        session.active = false;

        emit SessionRevoked(account, key);
    }

    function _pay(Pay calldata payment, bytes calldata signature) internal {
        if (payment.account.code.length == 0) revert NotAnAccount(payment.account);
        if (uint256(payment.deadline) < block.timestamp) {
            revert PaymentExpired(payment.deadline, block.timestamp);
        }
        if (usedNonce[payment.signer][payment.nonce]) revert NonceUsed(payment.signer, payment.nonce);

        bytes32 digest = _hashTypedDataV4(_payHash(payment));
        bool isSession = payment.signer != IPhilaeAccount(payment.account).PK_HASH();
        Session storage session = _sessions[payment.account][payment.signer];

        if (isSession) {
            _requireSessionAuthorized(payment, session, digest, signature);
            _requireSessionPolicy(payment, session);
        } else if (!_isValidAccountSignature(payment.account, digest, signature)) {
            revert NotAuthorizedSigner(payment.signer);
        }

        _requireMerchant(payment);

        if (isSession) _requirePinnedPayout(payment);

        _requireReceiptDigest(payment);
        _requireAllowance(payment.account, payment.amount);

        usedNonce[payment.signer][payment.nonce] = true;

        if (isSession) {
            _applySessionSpend(payment, session);
        }

        _emitReceiptPaid(payment, isSession, session);

        asset.safeTransferFrom(payment.account, payment.to, payment.amount);
    }

    function _requirePinnedPayout(Pay calldata payment) internal view {
        address pinnedPayout = sessionPayout[payment.account][payment.signer][payment.merchantId];
        if (payment.to != pinnedPayout) {
            revert PinnedPayoutMismatch(payment.merchantId, payment.to, pinnedPayout);
        }
    }

    function _requireReceiptDigest(Pay calldata payment) internal view {
        bytes32 expectedDigest = receiptDigestFor(payment);
        if (payment.receiptDigest != expectedDigest) {
            revert DigestMismatch(payment.receiptDigest, expectedDigest);
        }
    }

    function _requireAllowance(address account, uint256 amount) internal view {
        uint256 available = asset.allowance(account, address(this));
        if (available < amount) revert InsufficientAllowance(available, amount);
    }

    function _emitReceiptPaid(Pay calldata payment, bool isSession, Session storage session) internal {
        emit ReceiptPaid(
            payment.account,
            payment.signer,
            isSession ? session.agentId : bytes32(0),
            payment.merchantId,
            payment.to,
            payment.amount,
            payment.category,
            payment.receiptDigest,
            payment.decisionHash
        );
    }

    function _requireSessionAuthorized(
        Pay calldata payment,
        Session storage session,
        bytes32 digest,
        bytes calldata signature
    ) internal view {
        if (!session.active) revert SessionInactive(payment.account, payment.signer);
        if (uint256(session.expiresAt) < block.timestamp) {
            revert SessionExpired(payment.account, payment.signer, session.expiresAt);
        }
        if (!_isValidMLDSASignature(payment.signer, digest, signature)) {
            revert NotAuthorizedSigner(payment.signer);
        }
    }

    function _requireSessionPolicy(Pay calldata payment, Session storage session) internal view {
        if (payment.amount == 0) revert ZeroAmount();
        if (payment.amount > uint256(session.perPaymentCap)) {
            revert AmountAboveSessionCap(payment.amount, session.perPaymentCap);
        }
        if ((session.categoryMask & (uint32(1) << payment.category)) == 0) {
            revert CategoryNotAllowed(payment.account, payment.signer, payment.category, session.categoryMask);
        }
        if (!sessionMerchant[payment.account][payment.signer][payment.merchantId]) {
            revert MerchantNotAllowed(payment.account, payment.signer, payment.merchantId);
        }
        if (payment.decisionHash == bytes32(0)) revert ZeroDecisionHash();
    }

    function _applySessionSpend(Pay calldata payment, Session storage session) internal {
        uint64 today = uint64(block.timestamp / 1 days);
        if (session.day != today) {
            session.day = today;
            session.spentToday = 0;
        }

        uint128 amount = uint128(payment.amount);
        uint256 nextDaily = uint256(session.spentToday) + amount;
        if (nextDaily > session.dailyCap) {
            revert DailyCapExceeded(session.spentToday, session.dailyCap, payment.amount);
        }

        uint256 nextTotal = uint256(session.spentTotal) + amount;
        if (nextTotal > session.totalCap) {
            revert TotalCapExceeded(session.spentTotal, session.totalCap, payment.amount);
        }

        session.spentToday = uint128(nextDaily);
        session.spentTotal = uint128(nextTotal);
    }

    function _requireMerchant(Pay calldata payment) internal view {
        MerchantRegistry.Merchant memory merchant = registry.merchantOf(payment.merchantId);

        if (!merchant.active) revert MerchantInactive(payment.merchantId);
        if (payment.to != merchant.payout) {
            revert MerchantPayoutMismatch(payment.merchantId, payment.to, merchant.payout);
        }
        // A payout that is an EOA would put the merchant's money behind an ECDSA
        // key, which is exactly what this router exists to avoid.
        if (payment.to.code.length == 0) revert PayoutNotSmartAccount(payment.to);
        try IPhilaeAccount(payment.to).PK_HASH() returns (bytes32 keyHash) {
            if (keyHash == bytes32(0)) revert PayoutNotSmartAccount(payment.to);
        } catch {
            revert PayoutNotSmartAccount(payment.to);
        }
        if ((merchant.categoryMask & (uint32(1) << payment.category)) == 0) {
            revert MerchantCategoryNotAllowed(payment.merchantId, payment.category, merchant.categoryMask);
        }
    }

    /// @dev ERC-1271 over the account contract, which verifies ML-DSA itself.
    ///      No ECDSA fallback: an account without code does not reach here.
    function _isValidAccountSignature(address account, bytes32 digest, bytes calldata signature)
        internal
        view
        returns (bool)
    {
        if (account.code.length == 0) return false;

        try IPhilaeAccount(account).isValidSignature(digest, signature) returns (bytes4 result) {
            return result == ERC1271_MAGIC;
        } catch {
            return false;
        }
    }

    /// @dev `signature` is abi.encode(bytes publicKey, bytes mlDsaSignature).
    function _isValidMLDSASignature(bytes32 key, bytes32 digest, bytes calldata signature)
        internal
        view
        returns (bool)
    {
        (bytes memory publicKey, bytes memory mlDsaSignature) = abi.decode(signature, (bytes, bytes));
        if (keccak256(publicKey) != key) return false;

        return verifier.verify(publicKey, digest, mlDsaSignature);
    }

    function _payHash(Pay calldata payment) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                PAY_TYPEHASH,
                payment.account,
                payment.signer,
                payment.merchantId,
                payment.to,
                payment.amount,
                payment.category,
                payment.itemsHash,
                payment.issuedAt,
                payment.receiptDigest,
                payment.decisionHash,
                payment.nonce,
                payment.deadline
            )
        );
    }

    function _sessionGrantHash(SessionGrant calldata grant) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                SESSION_GRANT_TYPEHASH,
                grant.account,
                grant.key,
                grant.agentId,
                grant.perPaymentCap,
                grant.dailyCap,
                grant.totalCap,
                grant.categoryMask,
                grant.expiresAt,
                grant.nonce,
                grant.deadline,
                grant.merchantIdsHash
            )
        );
    }

    function _sessionRevokeHash(SessionRevoke calldata revoke) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(SESSION_REVOKE_TYPEHASH, revoke.account, revoke.key, revoke.nonce, revoke.deadline)
        );
    }
}
