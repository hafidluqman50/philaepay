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
import { deployAccount } from '@/lib/api';

type Account = {
    label: string;
    address: string;
    index: number;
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

    const loadAccounts = async (secret: string) => {
        const vault = await openVault(secret);
        if (!vault) {
            setError('Wrong password. Try again.');
            return;
        }

        setWords(vault.words);
        setVaultPassword(secret);

        const next: Account[] = [];
        for (let index = 0; index < 5; index += 1) {
            const wallet = await walletFromWords(vault.words, index);
            next.push({ label: `Account ${index + 1}`, address: wallet.address, index });
        }
        setAccounts(next);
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
            const wallet = await walletFromWords(words, account.index);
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
                        {error ? <div className="text-[13px] text-red-text">{error}</div> : null}
                    </div>
                )}
            </div>
        </Sheet>
    );
}
