import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { keccak256, type Hex } from 'viem';

/**
 * ML-DSA-65 wallet derivation.
 *
 * FIPS 204 key generation takes a 32-byte seed. We derive that seed from the
 * BIP39 entropy with HKDF-SHA256 and an explicit domain string, so the same
 * recovery phrase always produces the same key, and a BIP39 phrase used for an
 * ECDSA wallet can never collide with this one.
 */
const DOMAIN = 'philaepay/mldsa65/v1';

export type MlDsaKey = {
    publicKey: Uint8Array;
    secretKey: Uint8Array;
};

export function deriveKey(entropy: Uint8Array, index = 0): MlDsaKey {
    const domain = index === 0 ? DOMAIN : `${DOMAIN}:${index}`;
    const seed = hkdf(sha256, entropy, new Uint8Array(0), new TextEncoder().encode(domain), 32);

    return ml_dsa65.keygen(seed);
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
