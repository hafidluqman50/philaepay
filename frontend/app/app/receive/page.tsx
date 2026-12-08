'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Screen } from '@/components/Screen';
import { Toast } from '@/components/Overlay';
import { useAuthGuard } from '@/hooks/useAuth';
import { useAccount } from '@/hooks/queries';
import { shortAddress } from '@/lib/format';

export default function Receive() {
    const ready = useAuthGuard();
    const account = useAccount();
    const [toast, setToast] = useState('');
    const [copied, setCopied] = useState(false);
    const copiedTimer = useRef<number | null>(null);
    const address = account.data?.address ?? '';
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

    if (!ready) {
        return null;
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

    return (
        <Screen>
            <Toast message={toast} />
            <div className="flex flex-col gap-14 px-22 pt-24">
                <div className="flex items-center justify-between gap-12">
                    <Link
                        className="flex min-h-[36px] items-center justify-center rounded-button bg-transparent px-12 font-[600] text-[14px] tracking-[.4px] text-ink ring-1 ring-inset ring-outline transition hover:bg-surface active:scale-[.97]"
                        href="/app/home"
                    >
                        ← Back
                    </Link>
                    <span className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Receive</span>
                </div>

                <div className="stg flex flex-col gap-14">
                    <h1 className="font-[300] text-[30px] leading-[36px] tracking-[-.3px]">Get paid in tUSD8</h1>

                    <div className="self-center rounded-card bg-white p-16">
                        {address ? (
                            <QRCodeSVG
                                aria-label="QR code for your address"
                                bgColor="#ffffff"
                                fgColor="#181818"
                                level="M"
                                marginSize={0}
                                size={168}
                                value={paymentUri}
                            />
                        ) : (
                            <div className="h-[168px] w-[168px]" />
                        )}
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

                </div>
            </div>
        </Screen>
    );
}
