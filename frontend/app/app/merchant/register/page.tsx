'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { Toast } from '@/components/Overlay';
import { useAuthGuard } from '@/hooks/useAuth';
import { useAccount } from '@/hooks/queries';
import { registerMerchant } from '@/lib/merchant';
import { openVault } from '@/lib/vault';
import { getWalletSession, setWalletSession } from '@/lib/wallet';

const CATEGORIES = [
    'Subscriptions',
    'Utilities',
    'Groceries',
    'Transport',
    'Dining',
    'Health',
    'Education',
    'Retail',
    'Other',
];

export default function RegisterMerchant() {
    const ready = useAuthGuard();
    const router = useRouter();
    const queryClient = useQueryClient();
    const account = useAccount();
    const [category, setCategory] = useState(1);
    const [metadata, setMetadata] = useState('');
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [toast, setToast] = useState('');
    const [merchantId, setMerchantId] = useState<number | null>(null);

    if (!ready) {
        return null;
    }

    const address = account.data?.address ?? '';

    const unlock = async (): Promise<ReturnType<typeof getWalletSession>> => {
        const session = getWalletSession();
        if (session) {
            return session;
        }

        const vault = await openVault(password);
        if (!vault) {
            setError('Wrong device password.');
            return null;
        }

        const next = {
            secretKey: vault.secretKey,
            publicKey: vault.publicKey,
            pkHash: vault.pkHash,
            address: vault.address,
        };
        setWalletSession(next);

        return next;
    };

    const submit = async () => {
        if (busy) {
            return;
        }

        setError('');
        setBusy(true);
        try {
            const wallet = await unlock();
            if (!wallet) {
                return;
            }

            const result = await registerMerchant(wallet, { category, metadataURI: metadata });
            setMerchantId(result.merchantId);
            setToast('Merchant registered from this account');
            await queryClient.invalidateQueries({ queryKey: ['payees'] });
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'Could not register the merchant');
        } finally {
            setBusy(false);
        }
    };

    return (
        <Screen nav={false}>
            <Toast message={toast} />
            <div className="flex min-h-screen flex-col gap-14 px-22 pt-24 pb-32">
                <div className="flex items-center justify-between gap-12">
                    <Link
                        className="flex min-h-[36px] items-center justify-center rounded-button px-12 font-[600] text-[14px] text-ink ring-1 ring-inset ring-outline"
                        href="/app/home"
                    >
                        ← Back
                    </Link>
                    <span className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Merchant</span>
                </div>

                <h1 className="font-[300] text-[30px] leading-[36px] tracking-[-.3px]">Take payments</h1>
                <p className="text-[14px] leading-[1.5] text-muted">
                    This registers you as a merchant from your own smart account. The owner and the payout
                    are this account, so the merchant wallet is protected by an ML-DSA key — not an ECDSA key.
                </p>

                <div className="rounded-card bg-surface px-14 py-12">
                    <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Payout account</div>
                    <div className="mt-4 font-mono text-[13px]">{address || '—'}</div>
                </div>

                <label className="flex flex-col gap-[6px] text-[12px] text-muted">
                    Category
                    <select
                        className="h-48 w-full rounded-input bg-surface px-14 text-[16px] text-ink outline-none"
                        onChange={(event) => setCategory(Number(event.target.value))}
                        value={category}
                    >
                        {CATEGORIES.map((name, index) => (
                            <option key={name} value={index}>
                                {name}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="flex flex-col gap-[6px] text-[12px] text-muted">
                    Metadata URL (optional)
                    <input
                        className="h-48 w-full rounded-input bg-surface px-14 text-[16px] text-ink outline-none"
                        onChange={(event) => setMetadata(event.target.value)}
                        placeholder="https://…"
                        value={metadata}
                    />
                </label>

                {!getWalletSession() ? (
                    <label className="flex flex-col gap-[6px] text-[12px] text-muted">
                        Device password
                        <input
                            className="h-48 w-full rounded-input bg-surface px-14 text-[16px] text-ink outline-none"
                            onChange={(event) => setPassword(event.target.value)}
                            placeholder="Unlock to sign"
                            type="password"
                            value={password}
                        />
                    </label>
                ) : null}

                {error ? <div className="text-[13px] text-red-text">{error}</div> : null}

                {merchantId ? (
                    <div className="rounded-card bg-surface px-14 py-12">
                        <div className="font-[600] text-[13px]">Merchant #{merchantId} registered</div>
                        <Link className="mt-8 inline-block text-[13px] text-red" href={`/app/merchant/${merchantId}`}>
                            Open merchant QR →
                        </Link>
                    </div>
                ) : null}

                <div className="flex-1" />
                <Button className={busy ? 'opacity-[.5]!' : ''} onClick={submit} type="button">
                    {busy ? 'Registering…' : 'Register merchant'}
                </Button>
            </div>
        </Screen>
    );
}
