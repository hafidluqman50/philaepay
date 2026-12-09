'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Button } from '@/components/Button';
import { Sheet } from '@/components/Overlay';
import { ADDRESS_KEY, loginWallet } from '@/lib/onboard';
import { shortAddress } from '@/lib/format';
import { openVault, saveVault } from '@/lib/vault';
import { getWalletSession } from '@/lib/wallet';
import { bytesToHex, signMessage, deployMessage } from '@/lib/mldsa';
import { walletFromWords, isDeployed } from '@/lib/account';
import type { DerivationId } from '@/lib/derivation';
import { deployAccount } from '@/lib/api';

type Account = {
    label: string;
    address: string;
    index: number;
    created: boolean;
};

export function AccountSwitcher({
    open,
    currentAddress,
    onClose,
    onSwitched,
}: {
    open: boolean;
    currentAddress: string;
    onClose: () => void;
    onSwitched: () => void;
}) {
    const queryClient = useQueryClient();
    const [words, setWords] = useState<string[] | null>(null);
    const [vaultPassword, setVaultPassword] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [accounts, setAccounts] = useState<Account[]>([]);
    const [nextIndex, setNextIndex] = useState<number | null>(null);
    const [mode, setMode] = useState<DerivationId>('legacy');
    const [passphrase, setPassphrase] = useState<string | undefined>(undefined);

    const loadAccounts = async (secret: string) => {
        const vault = await openVault(secret);
        if (!vault) {
            setError('Wrong password. Try again.');
            return;
        }

        setWords(vault.words);
        setVaultPassword(secret);
        setMode(vault.derivation);
        setPassphrase(vault.passphrase);

        // Only accounts that actually exist on chain are listed. The rest are
        // just derivable addresses, and showing them as if they were accounts was
        // confusing: five rows appeared for a wallet that had one.
        //
        // Indices 0-4 are re-derived with the mode and passphrase the vault
        // recorded, so an account never changes scheme under the user.
        const candidates = await Promise.all(
            Array.from({ length: 5 }, async (_, index) => {
                const wallet = await walletFromWords(vault.words, {
                    mode: vault.derivation,
                    passphrase: vault.passphrase,
                    index,
                });
                const created = await isDeployed(wallet.address);
                return { label: `Account ${index + 1}`, address: wallet.address, index, created };
            }),
        );

        setAccounts(candidates.filter((account) => account.created));
        // the next derivable index is offered explicitly instead of being shown
        // as if the account already existed
        const free = candidates.find((account) => !account.created);
        setNextIndex(free ? free.index : null);
    };

    useEffect(() => {
        if (!open) {
            return;
        }
        if (getWalletSession()) {
            void loadAccounts('');
        }
    }, [open]);

    const unlock = async () => {
        const vault = await openVault(password);
        if (!vault) {
            setError('Wrong password. Try again.');
            return;
        }
        setError('');
        await loadAccounts(password);
    };

    const createAccount = async () => {
        if (!words || busy || nextIndex === null) {
            return;
        }

        setBusy(true);
        setError('');
        try {
            const index = nextIndex;
            const wallet = await walletFromWords(words, { mode, passphrase, index });
            const timestamp = Math.floor(Date.now() / 1000);
            await deployAccount({
                account: wallet.address,
                pkHash: wallet.pkHash,
                salt: wallet.salt,
                timestamp,
                signature: signMessage(
                    { publicKey: wallet.key.publicKey, secretKey: wallet.key.secretKey },
                    deployMessage(wallet.pkHash, wallet.salt, timestamp),
                ),
                publicKey: wallet.publicKey,
            });
            await loadAccounts(vaultPassword);
            setError(`Account ${index + 1} created. Open it once it appears.`);
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'Could not create the account');
        } finally {
            setBusy(false);
        }
    };

    const choose = async (account: Account) => {
        if (!words || busy) {
            return;
        }
        if (account.address.toLowerCase() === currentAddress.toLowerCase()) {
            onClose();
            return;
        }
        setBusy(true);
        setError('');
        try {
            const wallet = await walletFromWords(words, { mode, passphrase, index: account.index });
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

            const secretKey = `0x${bytesToHex(wallet.key.secretKey)}`;
            await saveVault({
                password: vaultPassword,
                words,
                accountIndex: account.index,
                secretKey,
                publicKey: wallet.publicKey,
                pkHash: wallet.pkHash,
                salt: wallet.salt,
                address: wallet.address,
                derivation: wallet.mode,
                passphrase,
            });
            await loginWallet({
                secretKey,
                publicKey: wallet.publicKey,
                pkHash: wallet.pkHash,
                address: wallet.address,
            });

            window.localStorage.setItem(ADDRESS_KEY, wallet.address);
            await queryClient.refetchQueries();
            onSwitched();
            onClose();
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'Could not switch account');
        } finally {
            setBusy(false);
        }
    };

    return (
        <Sheet open={open} onClose={onClose}>
            <div className="flex flex-col gap-12">
                <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Switch account</div>
                {accounts.length === 0 ? (
                    <>
                        <p className="text-[14px] leading-[1.5] text-muted">
                            Enter your device password to list the accounts on this phrase.
                        </p>
                        <input
                            className="h-48 w-full rounded-input bg-surface px-14 text-[16px] text-ink outline-none"
                            onChange={(event) => setPassword(event.target.value)}
                            placeholder="Device password"
                            type="password"
                            value={password}
                        />
                        {error ? <div className="text-[13px] text-red-text">{error}</div> : null}
                        <Button onClick={unlock} type="button">
                            Unlock
                        </Button>
                    </>
                ) : (
                    <div className="flex flex-col gap-8">
                        {accounts.map((account) => (
                            <button
                                className={`flex items-center justify-between rounded-card bg-surface px-14 py-12 text-left transition ${
                                    account.address.toLowerCase() === currentAddress.toLowerCase() ? 'ring-1 ring-red' : ''
                                }`}
                                disabled={busy}
                                key={account.index}
                                onClick={() => choose(account)}
                                type="button"
                            >
                                <span className="font-[600] text-[14px]">{account.label}</span>
                                <span className="font-mono text-[12px] text-muted">{shortAddress(account.address)}</span>
                            </button>
                        ))}
                        {nextIndex !== null ? (
                            <button
                                className="flex items-center justify-between rounded-card bg-canvas px-14 py-12 text-left ring-1 ring-inset ring-outline"
                                disabled={busy}
                                onClick={createAccount}
                                type="button"
                            >
                                <span>
                                    <span className="block font-[600] text-[14px]">Create Account {nextIndex + 1}</span>
                                    <span className="mt-2 block text-[12px] text-muted">Does not exist yet</span>
                                </span>
                                <span className="text-[18px] text-muted">+</span>
                            </button>
                        ) : null}
                        {error ? <div className="text-[13px] text-red-text">{error}</div> : null}
                    </div>
                )}
            </div>
        </Sheet>
    );
}
