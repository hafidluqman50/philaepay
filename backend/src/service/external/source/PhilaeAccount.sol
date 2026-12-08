// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

interface IMLDSAVerifier {
    function verify(bytes calldata publicKey, bytes32 message, bytes calldata signature)
        external
        view
        returns (bool);
}

interface IPhilaeAccount {
    function PK_HASH() external view returns (bytes32);

    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4);
}

/// @notice Smart account owned by an ML-DSA-65 public key. No ECDSA anywhere.
/// @dev Two entry points:
///      - `isValidSignature` (ERC-1271) so the router accepts an owner payment signed
///        by the ML-DSA key.
///      - `execute` so the account itself can call the token (e.g. `approve`), authorized
///        by the same ML-DSA key.
///      The key hash is fixed at construction. There is no owner key rotation here; a
///      new key means a new account, deployed by the factory.
contract PhilaeAccount {
    bytes4 private constant ERC1271_MAGIC = 0x1626ba7e;
    bytes4 private constant ERC1271_INVALID = 0xffffffff;

    IMLDSAVerifier public immutable VERIFIER;
    bytes32 public immutable PK_HASH;

    mapping(uint256 nonce => bool used) public usedNonce;

    event Executed(address indexed target, uint256 value, bytes data, uint256 nonce);
    event Received(address indexed from, uint256 amount);

    error NotSelf();
    error InvalidSignature();
    error NonceUsed(uint256 nonce);
    error ExecutionFailed(bytes reason);

    constructor(address verifier, bytes32 pkHash) {
        VERIFIER = IMLDSAVerifier(verifier);
        PK_HASH = pkHash;
    }

    receive() external payable {
        emit Received(msg.sender, msg.value);
    }

    /// @notice ERC-1271. `signature` is abi.encode(bytes publicKey, bytes mlDsaSignature).
    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4) {
        if (!_verify(hash, signature)) return ERC1271_INVALID;

        return ERC1271_MAGIC;
    }

    /// @notice Executes a call as the account, authorized by the ML-DSA owner key.
    function execute(address target, uint256 value, bytes calldata data, uint256 nonce, bytes calldata signature)
        external
        returns (bytes memory)
    {
        if (usedNonce[nonce]) revert NonceUsed(nonce);

        bytes32 digest = executeDigest(target, value, data, nonce);
        if (!_verify(digest, signature)) revert InvalidSignature();

        usedNonce[nonce] = true;

        (bool ok, bytes memory result) = target.call{value: value}(data);
        if (!ok) revert ExecutionFailed(result);

        emit Executed(target, value, data, nonce);

        return result;
    }

    function executeDigest(address target, uint256 value, bytes calldata data, uint256 nonce)
        public
        view
        returns (bytes32)
    {
        return keccak256(
            abi.encode(
                keccak256("PhilaeAccount.Execute(uint256 chainId,address account,address target,uint256 value,bytes32 dataHash,uint256 nonce)"),
                block.chainid,
                address(this),
                target,
                value,
                keccak256(data),
                nonce
            )
        );
    }

    function _verify(bytes32 message, bytes calldata signature) internal view returns (bool) {
        (bytes memory publicKey, bytes memory mlDsaSignature) = abi.decode(signature, (bytes, bytes));
        if (keccak256(publicKey) != PK_HASH) return false;

        return VERIFIER.verify(publicKey, message, mlDsaSignature);
    }
}
