import { setToken, requestNonce, walletLogin, deployAccount } from './api';
import { isDeployed, walletFromWords, type Wallet } from './account';
import { signMessage, deployMessage } from './mldsa';
import { saveVault } from './vault';
import { setWalletSession } from './wallet';

export const ADDRESS_KEY = 'philaepay.address';

/**
 * The whole wallet creation path: phrase → ML-DSA key → counterfactual account
 * address → deploy if needed → device vault → login.
 *
 * The account is permissionless: anyone can deploy it, and it may already hold
 * tokens before it exists because the balance is a token mapping.
 */
const accountIndex = 0;

export async function createWallet(words: string[], password: string): Promise<Wallet> {
    const wallet = await walletFromWords(words);

    if (!(await isDeployed(wallet.address))) {
        const timestamp = Math.floor(Date.now() / 1000);
        const signature = signMessage(
            { publicKey: wallet.key.publicKey, secretKey: wallet.key.secretKey },
            deployMessage(wallet.pkHash, wallet.salt, timestamp),
        );
        await deployAccount({
            account: wallet.address,
            pkHash: wallet.pkHash,
            salt: wallet.salt,
            timestamp,
            signature,
            publicKey: wallet.publicKey,
        });
    }

    await saveVault({
        password,
        words,
        accountIndex: accountIndex,
        secretKey: `0x${bytesToHex(wallet.key.secretKey)}`,
        publicKey: wallet.publicKey,
        pkHash: wallet.pkHash,
        salt: wallet.salt,
        address: wallet.address,
    });

    await loginWallet({
        secretKey: `0x${bytesToHex(wallet.key.secretKey)}`,
        publicKey: wallet.publicKey,
        pkHash: wallet.pkHash,
        address: wallet.address,
    });

    window.localStorage.setItem(ADDRESS_KEY, wallet.address);

    return wallet;
}

export async function loginWallet(wallet: {
    secretKey: string;
    publicKey: string;
    pkHash: string;
    address: string;
}): Promise<void> {
    const { nonce } = await requestNonce(wallet.address);
    const signature = signMessage(
        { publicKey: hexToBytes(wallet.publicKey), secretKey: hexToBytes(wallet.secretKey) },
        `philaepay:${nonce}`,
    );
    const token = await walletLogin(wallet.address, nonce, signature, wallet.publicKey);

    setToken(token);
    setWalletSession(wallet);
}

function bytesToHex(bytes: Uint8Array): string {
    let out = '';
    for (let i = 0; i < bytes.length; i += 1) {
        out += bytes[i].toString(16).padStart(2, '0');
    }
    return out;
}

function hexToBytes(hex: string): Uint8Array {
    const body = hex.startsWith('0x') ? hex.slice(2) : hex;
    const out = new Uint8Array(body.length / 2);
    for (let i = 0; i < out.length; i += 1) {
        out[i] = Number.parseInt(body.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
}
