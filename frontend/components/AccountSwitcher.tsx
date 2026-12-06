'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { mnemonicToAccount } from 'viem/accounts';
import { Button } from '@/components/Button';
import { Sheet } from '@/components/Overlay';
import { useRestoreAccount } from '@/hooks/queries';
import { setToken } from '@/lib/api';
import { shortAddress } from '@/lib/format';
import { PRIMARY_ACCOUNT_KEY, PRIMARY_ADDRESS_INDEX_KEY, PRIMARY_ADDRESS_KEY } from '@/lib/recovery';
import { openVault, saveVault } from '@/lib/vault';
import { getWalletSession, setWalletSession } from '@/lib/wallet';

type Account = {
    label: string;
    address: string;
    accountIndex: number;
    addressIndex: number;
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
    const login = useRestoreAccount();
    const queryClient = useQueryClient();
    const [unlocked, setUnlocked] = useState<{ words: string[]; password: string } | null>(null);
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!open) {
            return;
        }
        const session = getWalletSession();
        if (session) {
            setUnlocked({ words: session.words, password: session.password });
        }
    }, [open]);

    const accounts = useMemo<Account[]>(() => {
        if (!unlocked) {
            return [];
        }
        const phrase = unlocked.words.join(' ');
        const seen = new Set<string>();
        const result: Account[] = [];
        for (let index = 0; index < 5; index += 1) {
            const address = mnemonicToAccount(phrase, { accountIndex: 0, addressIndex: index }).address;
            if (seen.has(address.toLowerCase())) {
                continue;
            }
            seen.add(address.toLowerCase());
            result.push({ label: `Account ${index + 1}`, address, accountIndex: 0, addressIndex: index });
        }
        return result;
    }, [unlocked]);

    const unlock = async () => {
        const vault = await openVault(password);
        if (!vault) {
            setError('Wrong password. Try again.');
            return;
        }
        setError('');
        setUnlocked({ words: vault.words, password });
    };

    const choose = async (account: Account) => {
        if (!unlocked || busy) {
            return;
        }
        if (account.address.toLowerCase() === currentAddress.toLowerCase()) {
            onClose();
            return;
        }
        setBusy(true);
        setError('');
        try {
            const body = await login.mutateAsync({
                words: unlocked.words,
                accountIndex: account.accountIndex,
                addressIndex: account.addressIndex,
            });
            await saveVault({
                password: unlocked.password,
                words: unlocked.words,
                address: body.address,
                accountIndex: account.accountIndex,
                addressIndex: account.addressIndex,
            });
            setToken(body.token);
            window.localStorage.setItem('philaepay.address', body.address);
            window.localStorage.setItem(PRIMARY_ADDRESS_KEY, body.address);
            window.localStorage.setItem(PRIMARY_ACCOUNT_KEY, String(account.accountIndex));
            window.localStorage.setItem(PRIMARY_ADDRESS_INDEX_KEY, String(account.addressIndex));
            setWalletSession({
                words: unlocked.words,
                password: unlocked.password,
                address: body.address,
                accountIndex: account.accountIndex,
                addressIndex: account.addressIndex,
            });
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
                <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-red-text">Switch account</div>
                <div className="font-[300] text-[24px] leading-[1.25]">Choose your primary account</div>
                {!unlocked ? (
                    <div className="flex flex-col gap-10 rounded-card bg-surface px-16 py-16">
                        <div className="text-[13px] leading-[1.5] text-muted">Enter the device password to unlock the accounts on this seed.</div>
                        <input
                            className="h-48 w-full rounded-input bg-canvas px-14 text-[16px]! font-[400]! text-ink outline-none"
                            onChange={(event) => setPassword(event.target.value)}
                            placeholder="Device password"
                            type="password"
                            value={password}
                        />
                        <Button className="font-[600]! text-[14px]!" onClick={unlock} type="button">Unlock accounts</Button>
                    </div>
                ) : (
                    <div className="rounded-card bg-surface px-16 py-16">
                        <div className="flex flex-col">
                            {accounts.map((account) => {
                                const active = account.address.toLowerCase() === currentAddress.toLowerCase();
                                return (
                                    <button
                                        key={account.address}
                                        className={`flex items-center justify-between gap-10 border-b border-hairline px-2 py-12 text-left last:border-b-0 ${active ? 'text-ink' : 'text-soft'}`}
                                        disabled={busy}
                                        onClick={() => choose(account)}
                                        type="button"
                                    >
                                        <span className="font-[600] text-[15px]">{account.label}</span>
                                        <span className="flex items-center gap-10">
                                            <span className="font-mono text-[12px]">{shortAddress(account.address)}</span>
                                            <span className={`flex h-[16px] w-[16px] items-center justify-center rounded-pill ${active ? 'bg-red' : 'shadow-[inset_0_0_0_1px_#666]'}`}>
                                                {active ? <span className="h-[6px] w-[6px] rounded-pill bg-white" /> : null}
                                            </span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
                {error ? <div className="text-[13px] leading-[normal] text-red-text">{error}</div> : null}
            </div>
        </Sheet>
    );
}
