const VAULT_KEY = 'philaepay.vault';
const ITERATIONS = 210_000;

export type VaultMeta = {
    address: string;
    pkHash: string;
    salt: string;
};

type VaultRecord = VaultMeta & {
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
        const record = JSON.parse(raw) as VaultRecord;
        if (!record.address || !record.pkHash || !record.salt) {
            return null;
        }
        return { address: record.address, pkHash: record.pkHash, salt: record.salt };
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
    const payload: VaultPayload = {
        secretKey: input.secretKey,
        publicKey: input.publicKey,
        words: input.words,
        accountIndex: input.accountIndex,
        address: input.address,
        pkHash: input.pkHash,
        salt: input.salt,
    };
    const encrypted = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: iv as BufferSource },
        key,
        encoder.encode(JSON.stringify(payload)),
    );
    const record: VaultRecord = {
        version: 2,
        saltBytes: toBase64(saltBytes),
        iv: toBase64(iv),
        data: toBase64(new Uint8Array(encrypted)),
        address: input.address,
        pkHash: input.pkHash,
        salt: input.salt,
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
        const record = JSON.parse(raw) as VaultRecord;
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
        return payload;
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
