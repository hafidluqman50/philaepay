export type WalletSession = {
    secretKey: string;
    publicKey: string;
    pkHash: string;
    address: string;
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
