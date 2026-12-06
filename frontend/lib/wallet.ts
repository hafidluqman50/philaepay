export type WalletSession = {
    words: string[];
    password: string;
    address: string;
    accountIndex: number;
    addressIndex: number;
};

let current: WalletSession | null = null;

export function setWalletSession(session: WalletSession): void {
    current = session;
}

export function getWalletSession(): WalletSession | null {
    return current;
}

export function clearWalletSession(): void {
    current = null;
}
