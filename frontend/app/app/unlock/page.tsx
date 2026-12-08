'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { loginWallet } from '@/lib/onboard';
import { shortAddress } from '@/lib/format';
import { getVaultMeta, openVault, type VaultMeta } from '@/lib/vault';

function UnlockFlow() {
    const router = useRouter();
    const params = useSearchParams();
    const next = params.get('next') ?? '';
    // only an in-app path is accepted, so this cannot be used as an open redirect
    const returnTo = next.startsWith('/app/') ? next : '/app/home';
    const [busy, setBusy] = useState(false);
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [meta, setMeta] = useState<VaultMeta | null>(null);
    const [checked, setChecked] = useState(false);
    const ready = password.length > 0 && !busy;
    const address = meta?.address ?? '';

    useEffect(() => {
        const stored = getVaultMeta();
        if (!stored) {
            router.replace('/app/welcome');
            return;
        }
        setMeta(stored);
        setChecked(true);
    }, [router]);

    const unlock = async () => {
        if (!ready || !meta) {
            return;
        }
        setError('');
        const vault = await openVault(password);
        if (!vault) {
            setError('Wrong password. Try again.');
            return;
        }
        if (vault.address.toLowerCase() !== meta.address.toLowerCase()) {
            setError('This password does not match the stored wallet.');
            return;
        }
        setBusy(true);
        try {
            await loginWallet({
                secretKey: vault.secretKey,
                publicKey: vault.publicKey,
                pkHash: vault.pkHash,
                address: vault.address,
            });
            window.localStorage.setItem('philaepay.address', vault.address);
            router.replace(returnTo);
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'Could not unlock');
        } finally {
            setBusy(false);
        }
    };

    if (!checked) {
        return null;
    }

    return (
        <Screen nav={false}>
            <div className="stg flex min-h-screen flex-col gap-14 p-[96px_22px_32px]">
                <div className="font-[600] text-[12px] uppercase leading-[normal] tracking-[.6px] text-red">Locked</div>
                <h1 className="font-[300] text-[30px] leading-[36px] tracking-[-.3px]">Welcome back</h1>
                <p className="text-[14px] leading-[1.5] text-muted">Enter your device password to sign payments on this phone.</p>
                <span className="self-start rounded-input bg-surface px-[10px] py-[6px] font-mono text-[12px] leading-[normal] text-white">{address ? shortAddress(address) : '—'}</span>
                <label className="flex flex-col gap-[6px] text-[12px] leading-[normal] text-muted">
                    Device password
                    <input
                        className="h-48 w-full rounded-input bg-surface px-14 text-[16px]! font-[400]! text-ink shadow-[inset_0_-1px_0_#666] outline-none transition-shadow placeholder:text-muted focus:shadow-[inset_0_0_0_2px_#da291c]"
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder="12+ characters"
                        type="password"
                        value={password}
                    />
                </label>
                {error ? <div className="text-[13px] leading-[normal] text-red-text">{error}</div> : null}
                <div className="text-[13px] leading-[normal] text-muted">Locks again after 15 minutes idle or when you close the tab.</div>

                <div className="flex-1" />
                <Button className={`font-[600]! text-[14px]! ${ready ? '' : 'opacity-[.4]!'}`} onClick={unlock} type="button">
                    Unlock
                </Button>
                <Link
                    className="flex min-h-48 items-center justify-center gap-8 rounded-button px-16 font-[600] text-[14px] tracking-[.4px] text-ink! ring-1 ring-inset ring-outline transition hover:bg-surface active:scale-[.97]"
                    href="/app/onboarding/import"
                >
                    Restore with recovery phrase
                </Link>
            </div>
        </Screen>
    );
}

export default function Unlock() {
    return (
        <Suspense fallback={null}>
            <UnlockFlow />
        </Suspense>
    );
}
