import type { DerivationId } from './derivation';

const VAULT_KEY = 'philaepay.vault';
const ITERATIONS = 210_000;

/** Record version. v2 had no `derivation`; v3 records the mode in the plaintext header. */
export const RECORD_VERSION = 3;

export type VaultMeta = {
    address: string;
    pkHash: string;
    salt: string;
    derivation: DerivationId;
};

export type VaultRecord = VaultMeta & {
    version: number;
    saltBytes: string;
    iv: string;
    data: string;
};

export type VaultPayload = VaultMeta & {
    secretKey: string;
    publicKey: string;
    words: string[];
    accountIndex: number;
    passphrase?: string;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64(bytes: Uint8Array): string {
    let binary = '';
    bytes.forEach((byte) => {
        binary += String.fromCharCode(byte);
    });
    return window.btoa(binary);
}

function fromBase64(value: string): Uint8Array {
    const binary = window.atob(value);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
    const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: salt as BufferSource, iterations: ITERATIONS, hash: 'SHA-256' },
        material,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt'],
    );
}

/**
 * Pure header migration, JSON string in and out. A record without `derivation`
 * can only have been written by a build that predates the `bip39` mode, so
 * `legacy` is the only value that build could have produced; it is a backfill,
 * not a guess. `saltBytes`, `iv` and `data` are left byte-identical and the
 * second call reports `changed: false`.
 */
export function migrateVaultRecord(raw: string): { record: VaultRecord; changed: boolean } {
    const parsed = JSON.parse(raw) as Partial<VaultRecord>;
    const record = parsed as VaultRecord;
    let changed = false;

    if (typeof record.derivation !== 'string' || record.derivation === '') {
        // Anything older than v3 shipped one derivation only.
        record.derivation = 'legacy';
        changed = true;
    }
    if (record.version !== RECORD_VERSION) {
        record.version = RECORD_VERSION;
        changed = true;
    }

    return { record, changed };
}

export function hasVault(): boolean {
    return typeof window !== 'undefined' && Boolean(window.localStorage.getItem(VAULT_KEY));
}

export function getVaultMeta(): VaultMeta | null {
    if (typeof window === 'undefined') {
        return null;
    }
    const raw = window.localStorage.getItem(VAULT_KEY);
    if (!raw) {
        return null;
    }
    try {
        const { record, changed } = migrateVaultRecord(raw);
        if (!record.address || !record.pkHash || !record.salt) {
            return null;
        }
        if (changed) {
            window.localStorage.setItem(VAULT_KEY, JSON.stringify(record));
        }
        return {
            address: record.address,
            pkHash: record.pkHash,
            salt: record.salt,
            derivation: record.derivation,
        };
    } catch {
        return null;
    }
}

export async function saveVault(input: VaultPayload & { password: string }): Promise<void> {
    if (typeof window === 'undefined' || !crypto.subtle) {
        throw new Error('This device does not support secure storage.');
    }
    const saltBytes = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(input.password, saltBytes);
    // The mode is in the plaintext header, not in the ciphertext: it is not a
    // secret and the header is what unlock reads before the password exists.
    const payload: VaultPayload = {
        secretKey: input.secretKey,
        publicKey: input.publicKey,
        words: input.words,
        accountIndex: input.accountIndex,
        address: input.address,
        pkHash: input.pkHash,
        salt: input.salt,
        derivation: input.derivation,
    };
    if (input.passphrase) {
        // Only inside the ciphertext: it is input to re-derivation of other indices.
        payload.passphrase = input.passphrase;
    }
    const encrypted = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: iv as BufferSource },
        key,
        encoder.encode(JSON.stringify(payload)),
    );
    const record: VaultRecord = {
        version: RECORD_VERSION,
        saltBytes: toBase64(saltBytes),
        iv: toBase64(iv),
        data: toBase64(new Uint8Array(encrypted)),
        address: input.address,
        pkHash: input.pkHash,
        salt: input.salt,
        derivation: input.derivation,
    };
    window.localStorage.setItem(VAULT_KEY, JSON.stringify(record));
}

export async function openVault(password: string): Promise<VaultPayload | null> {
    if (typeof window === 'undefined') {
        return null;
    }
    const raw = window.localStorage.getItem(VAULT_KEY);
    if (!raw) {
        return null;
    }
    try {
        const { record } = migrateVaultRecord(raw);
        const saltBytes = fromBase64(record.saltBytes);
        const iv = fromBase64(record.iv);
        const key = await deriveKey(password, saltBytes);
        const decrypted = await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: iv as BufferSource },
            key,
            fromBase64(record.data) as BufferSource,
        );
        const payload = JSON.parse(decoder.decode(decrypted)) as VaultPayload;
        if (!payload.secretKey || !payload.publicKey || !payload.pkHash || !payload.address) {
            return null;
        }
        // The header is authoritative for the mode.
        return { ...payload, derivation: record.derivation };
    } catch {
        return null;
    }
}

export function clearVault(): void {
    if (typeof window !== 'undefined') {
        window.localStorage.removeItem(VAULT_KEY);
    }
}

export { VAULT_KEY };
