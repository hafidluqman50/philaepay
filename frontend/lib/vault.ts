const VAULT_KEY = 'philaepay.vault';
const ITERATIONS = 210_000;

export type VaultMeta = {
    address: string;
    accountIndex: number;
    addressIndex: number;
};

type VaultRecord = VaultMeta & {
    version: number;
    salt: string;
    iv: string;
    data: string;
};

type VaultPayload = VaultMeta & {
    words: string[];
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
        if (!record.address || typeof record.accountIndex !== 'number' || typeof record.addressIndex !== 'number') {
            return null;
        }
        return { address: record.address, accountIndex: record.accountIndex, addressIndex: record.addressIndex };
    } catch {
        return null;
    }
}

export async function saveVault(input: {
    password: string;
    words: string[];
    address: string;
    accountIndex: number;
    addressIndex: number;
}): Promise<void> {
    if (typeof window === 'undefined' || !crypto.subtle) {
        throw new Error('This device does not support secure storage.');
    }
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(input.password, salt);
    const payload: VaultPayload = {
        words: input.words,
        address: input.address,
        accountIndex: input.accountIndex,
        addressIndex: input.addressIndex,
    };
    const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, encoder.encode(JSON.stringify(payload)));
    const record: VaultRecord = {
        version: 1,
        salt: toBase64(salt),
        iv: toBase64(iv),
        data: toBase64(new Uint8Array(encrypted)),
        address: input.address,
        accountIndex: input.accountIndex,
        addressIndex: input.addressIndex,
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
        const salt = fromBase64(record.salt);
        const iv = fromBase64(record.iv);
        const key = await deriveKey(password, salt);
        const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, fromBase64(record.data) as BufferSource);
        const payload = JSON.parse(decoder.decode(decrypted)) as VaultPayload;
        if (!Array.isArray(payload.words) || payload.words.length !== 12) {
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
