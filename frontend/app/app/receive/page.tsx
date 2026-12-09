'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Screen } from '@/components/Screen';
import { Toast } from '@/components/Overlay';
import { ErrorState } from '@/components/state/ErrorState';
import { PageSkeleton } from '@/components/state/PageSkeleton';
import { useAuthGuard } from '@/hooks/useAuth';
import { useAccount } from '@/hooks/queries';
import { usePageState } from '@/hooks/usePageState';
import { shortAddress } from '@/lib/format';

export default function Receive() {
    const ready = useAuthGuard();
    const account = useAccount();
    const state = usePageState(account);
    const [toast, setToast] = useState('');
    const [copied, setCopied] = useState(false);
    const copiedTimer = useRef<number | null>(null);
    const address = state.kind === 'ready' ? state.data.address : '';
    const paymentUri = address ? `ethereum:${address}@44005` : 'philaepay:pay';

    useEffect(() => {
        if (!toast) {
            return;
        }
        const timer = window.setTimeout(() => setToast(''), 2600);
        return () => window.clearTimeout(timer);
    }, [toast]);

    useEffect(
        () => () => {
            if (copiedTimer.current !== null) {
                window.clearTimeout(copiedTimer.current);
            }
        },
        [],
    );

    if (!ready || state.kind === 'loading') {
        return <PageSkeleton variant="receive" />;
    }

    const copy = async () => {
        if (!address) {
            return;
        }
        await navigator.clipboard.writeText(address);
        setCopied(true);
        setToast('Address copied');
        if (copiedTimer.current !== null) {
            window.clearTimeout(copiedTimer.current);
        }
        copiedTimer.current = window.setTimeout(() => setCopied(false), 2000);
    };

    const head = (title: string, onBack = true) => (
        <div className="flex items-center justify-between gap-12">
            {onBack ? (
                <Link
                    className="flex min-h-[36px] items-center justify-center rounded-button bg-transparent px-12 font-[600] text-[14px] tracking-[.4px] text-ink ring-1 ring-inset ring-outline transition hover:bg-surface active:scale-[.97]"
                    href="/app/home"
                >
                    ← Back
                </Link>
            ) : <span />}
            <span className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">{title}</span>
        </div>
    );

    return (
        <Screen>
            <Toast message={toast} />
            <div className="flex flex-col gap-14 px-22 pt-24">
                {head(state.kind === 'error' ? 'Receive · error' : 'Receive')}

                <div className="stg flex flex-col gap-14">
                    <h1 className="font-[300] text-[30px] leading-[36px] tracking-[-.3px]">Get paid in tUSD8</h1>

                    {state.kind === 'error' ? (
                        // The error replaces the QR: showing a code for an address we
                        // could not read would invite a transfer to the wrong place.
                        <div className="rounded-card bg-surface">
                            <ErrorState compact message={state.message} onRetry={state.retry} />
                        </div>
                    ) : (
                        <>
                            <div className="self-center rounded-card bg-white p-16">
                                <QRCodeSVG
                                    aria-label="QR code for your address"
                                    bgColor="#ffffff"
                                    fgColor="#181818"
                                    level="M"
                                    marginSize={0}
                                    size={168}
                                    value={paymentUri}
                                />
                            </div>

                            <div className="flex items-center justify-between gap-12 rounded-card bg-surface px-14 py-12">
                                <div>
                                    <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Your address</div>
                                    <div className="mt-4 font-mono text-[13px] text-white">{address ? shortAddress(address) : '—'}</div>
                                </div>
                                <button
                                    className="flex min-h-[40px] items-center justify-center rounded-button bg-white px-16 font-[600] text-[14px] tracking-[.4px] text-canvas transition active:scale-[.97]"
                                    onClick={copy}
                                    type="button"
                                >
                                    {copied ? 'Copied ✓' : 'Copy'}
                                </button>
                            </div>

                            <div className="text-[13px] leading-[1.45] text-muted">Aevum testnet only. Send tUSD8 here. Other networks or tokens will be lost.</div>
                        </>
                    )}
                </div>
            </div>
        </Screen>
    );
}
