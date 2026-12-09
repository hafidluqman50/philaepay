import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { keccak256, type Hex } from 'viem';

/**
 * ML-DSA-65 wallet derivation.
 *
 * FIPS 204 key generation takes a 32-byte seed. Each derivation mode derives that
 * seed with HKDF-SHA256 and an explicit domain string, so the same recovery phrase
 * always produces the same key, and a BIP39 phrase used for an ECDSA wallet can
 * never collide with this one.
 *
 * Two modes ship (`docs/derivation.md` is the normative spec):
 *
 * - `legacy` (frozen) consumes the BIP39 **entropy**.
 * - `bip39` (standard) consumes the 64-byte BIP39 **seed**, so the passphrase is honoured.
 *
 * The derivation itself lives in `lib/derivation.ts`; this module only owns the
 * primitives, so the domain strings exist exactly once.
 */
export const DOMAIN_LEGACY = 'philaepay/mldsa65/v1';
export const DOMAIN_BIP39 = 'philaepay/mldsa65/bip39/v1';

export type MlDsaKey = {
    publicKey: Uint8Array;
    secretKey: Uint8Array;
};

/** HKDF-SHA256 with an empty salt. The info string carries the domain and the index. */
export function seed32From(ikm: Uint8Array, domain: string, index = 0): Uint8Array {
    const info = index === 0 ? domain : `${domain}:${index}`;

    return hkdf(sha256, ikm, new Uint8Array(0), new TextEncoder().encode(info), 32);
}

/** FIPS 204 key generation from a 32-byte seed. Deterministic. */
export function keygenFromSeed32(seed32: Uint8Array): MlDsaKey {
    return ml_dsa65.keygen(seed32);
}

/** Frozen legacy mode: 32-byte seed from the BIP39 entropy. */
export function deriveKeyFromEntropy(entropy: Uint8Array, index = 0): MlDsaKey {
    return keygenFromSeed32(seed32From(entropy, DOMAIN_LEGACY, index));
}

/** Standard mode: 32-byte seed from the 64-byte BIP39 seed. */
export function deriveKeyFromSeed(bip39Seed: Uint8Array, index = 0): MlDsaKey {
    return keygenFromSeed32(seed32From(bip39Seed, DOMAIN_BIP39, index));
}

export function pkHashOf(publicKey: Uint8Array): Hex {
    return keccak256(publicKey);
}

/** `signature` is abi.encode(bytes publicKey, bytes mlDsaSignature), as the router expects. */
export function signDigest(key: MlDsaKey, digest: Hex): Hex {
    const signature = ml_dsa65.sign(hexToBytes(digest), key.secretKey);
    const encoded = encodeAbiBytes(key.publicKey, signature);

    return `0x${bytesToHex(encoded)}` as Hex;
}

/** Raw ML-DSA signature over an arbitrary message, as the login endpoint expects. */
export function signMessage(key: MlDsaKey, message: string): Hex {
    const signature = ml_dsa65.sign(new TextEncoder().encode(message), key.secretKey);

    return `0x${bytesToHex(signature)}` as Hex;
}

export function verifyDigest(publicKey: Uint8Array, digest: Hex, signature: Uint8Array): boolean {
    return ml_dsa65.verify(signature, hexToBytes(digest), publicKey);
}

export function hexToBytes(hex: Hex | string): Uint8Array {
    const body = hex.startsWith('0x') ? hex.slice(2) : hex;
    const out = new Uint8Array(body.length / 2);
    for (let i = 0; i < out.length; i += 1) {
        out[i] = Number.parseInt(body.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
}

export function bytesToHex(bytes: Uint8Array): string {
    let out = '';
    for (let i = 0; i < bytes.length; i += 1) {
        out += bytes[i].toString(16).padStart(2, '0');
    }
    return out;
}

function encodeAbiBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
    // abi.encode(bytes,bytes): two dynamic values at offsets 0x40 and 0x40+32+len(a)
    const paddedA = Math.ceil(a.length / 32) * 32;
    const paddedB = Math.ceil(b.length / 32) * 32;
    const total = 0x40 + 32 + paddedA + 32 + paddedB;
    const out = new Uint8Array(total);
    const view = new DataView(out.buffer);

    view.setUint32(28, 0x40, false);
    view.setUint32(60, 0x40 + 32 + paddedA, false);

    view.setUint32(0x40 + 28, a.length, false);
    out.set(a, 0x60);

    const bLenAt = 0x40 + 32 + paddedA;
    view.setUint32(bLenAt + 28, b.length, false);
    out.set(b, bLenAt + 32);

    return out;
}

/** The exact string the backend verifies before it spends relayer gas. */
export function deployMessage(pkHash: string, salt: string, timestamp: number): string {
    return `philaepay:deploy:${pkHash.toLowerCase()}:${salt.toLowerCase()}:${timestamp}`;
}

/**
 * The approval message, fixed on both sides: a mismatch here would silently
 * refuse every real approval (0007 §5.10). It is the same string for a single
 * payment and for a standing grant, with `amount` carrying the grant's cap.
 */
export function approvalMessage(
    account: string,
    billId: string,
    amount: number,
    expiresAtUnix: number,
    nonce: string,
): string {
    return `philaepay:approval:${account.toLowerCase()}:${billId}:${amount}:${expiresAtUnix}:${nonce}`;
}

/**
 * abi.encode(bytes publicKey, bytes signature) over a UTF-8 message. The backend
 * decodes this payload and verifies the raw signature against the account's
 * on-chain PK_HASH, the same binding wallet login uses.
 */
export function signApprovalPayload(key: MlDsaKey, message: string): Hex {
    const signature = ml_dsa65.sign(new TextEncoder().encode(message), key.secretKey);

    return `0x${bytesToHex(encodeAbiBytes(key.publicKey, signature))}` as Hex;
}
