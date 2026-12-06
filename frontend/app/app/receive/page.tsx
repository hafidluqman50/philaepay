'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Screen } from '@/components/Screen';
import { Tag } from '@/components/Tag';
import { Toast } from '@/components/Overlay';
import { useAuthGuard } from '@/hooks/useAuth';
import { useAccount, useClaimFaucet } from '@/hooks/queries';
import { shortAddress } from '@/lib/format';

export default function Receive() {
    const ready = useAuthGuard();
    const account = useAccount();
    const faucetClaimMutation = useClaimFaucet();
    const [toast, setToast] = useState('');
    const [copied, setCopied] = useState(false);
    const [faucetDone, setFaucetDone] = useState(false);
    const copiedTimer = useRef<number | null>(null);
    const busy = faucetClaimMutation.isPending;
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

    const faucetClaim = async () => {
        if (faucetDone || busy) {
            return;
        }
        try {
            const result = await faucetClaimMutation.mutateAsync();
            setFaucetDone(true);
            setToast(`+${(result.amount / 1_000_000).toFixed(2)} tUSD8 received`);
        } catch {
            setToast('The faucet did not send. Try again once.');
        }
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

                    <div className="flex flex-col gap-10 rounded-card bg-sheet p-16 shadow-[inset_0_0_0_1px_#303030]">
                        <div className="flex items-center justify-between gap-12">
                            <span className="font-[600] text-[16px]">Test money</span>
                            <Tag>Testnet</Tag>
                        </div>
                        <div className="text-[14px] text-muted">Add test tUSD8 from the demo faucet. Once per address.</div>
                        <button
                            className="flex min-h-48 items-center justify-center gap-8 rounded-button bg-red px-16 font-[600] text-[14px] tracking-[.4px] text-white transition active:scale-[.97]"
                            disabled={busy || faucetDone}
                            onClick={faucetClaim}
                            style={{ opacity: faucetDone ? 0.4 : 1 }}
                            type="button"
                        >
                            {busy ? <span className="spin h-[14px] w-[14px] rounded-pill border-2 border-white/40 border-t-white" /> : null}
                            {busy ? 'Sending…' : faucetDone ? 'Received' : 'Get test tUSD8'}
                        </button>
                    </div>
                </div>
            </div>
        </Screen>
    );
}
