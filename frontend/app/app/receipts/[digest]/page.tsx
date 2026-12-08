'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMemo } from 'react';
import { Screen } from '@/components/Screen';
import { Tag } from '@/components/Tag';
import { useAuthGuard } from '@/hooks/useAuth';
import { usePayees, useReceipt } from '@/hooks/queries';
import { formatAmount, formatDateTime, shortAddress } from '@/lib/format';

export default function ReceiptPage() {
    const ready = useAuthGuard();
    const params = useParams<{ digest: string }>();
    const receipt = useReceipt(params.digest);
    const payees = usePayees();
    const merchant = useMemo(() => {
        if (!receipt.data) {
            return '';
        }
        const match = (payees.data ?? []).find((payee) => payee.merchantId === receipt.data?.merchantId);
        return match?.name ?? `Registered shop #${receipt.data.merchantId}`;
    }, [payees.data, receipt.data]);

    if (!ready) {
        return null;
    }

    const data = receipt.data;
    const isTransfer = data?.kind === 'transfer';

    return (
        <Screen>
            <div className="flex flex-col gap-14 px-22 pt-24">
                <div className="flex items-center justify-between gap-12">
                    <Link
                        className="flex min-h-[36px] items-center justify-center rounded-button bg-transparent px-12 font-[600] text-[14px] tracking-[.4px] text-ink ring-1 ring-inset ring-outline transition hover:bg-surface active:scale-[.97]"
                        href="/app/home"
                    >
                        ← Back
                    </Link>
                    <Tag tone={data?.status === 'verified' ? 'verified' : 'none'}>{data ? data.status : 'Receipt'}</Tag>
                </div>

                <div className="stg flex flex-col gap-14">
                    <div>
                        <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-red">
                            {isTransfer ? 'Transfer receipt' : 'Merchant receipt'}
                        </div>
                        <h1 className="mt-8 font-[300] text-[30px] leading-[36px] tracking-[-.3px]">
                            {data ? (isTransfer ? shortAddress(data.to) : merchant) : '—'}
                        </h1>
                        <div className="mt-4 text-[13px] text-muted">
                            {data ? `${formatDateTime(data.blockTime)} · ${isTransfer ? 'sent by you' : 'paid by you'}` : '—'}
                        </div>
                    </div>

                    <div className="font-[300] text-[52px] leading-[1.1]">
                        {data ? formatAmount(data.amount, 3) : '—'}
                        <span className="text-[16px] font-[400] text-muted"> tUSD8</span>
                    </div>

                    {isTransfer && data ? (
                        <div className="rounded-card bg-surface px-16 py-4 text-[13px]">
                            <div className="flex items-center justify-between gap-12 py-14">
                                <span className="text-muted">From</span>
                                <span className="font-mono">{shortAddress(data.account)}</span>
                            </div>
                            <div className="flex items-center justify-between gap-12 py-14">
                                <span className="text-muted">To</span>
                                <span className="font-mono">{shortAddress(data.to)}</span>
                            </div>
                            <div className="flex items-center justify-between gap-12 py-14">
                                <span className="text-muted">Time</span>
                                <span>{formatDateTime(data.blockTime)}</span>
                            </div>
                            <div className="flex items-center justify-between gap-12 py-14">
                                <span className="text-muted">Transaction</span>
                                <span className="font-mono">{shortAddress(data.txHash)}</span>
                            </div>
                        </div>
                    ) : null}

                    {!isTransfer ? (
                    <div className="rounded-card bg-surface px-16 py-4">
                        <div className="flex items-center justify-between gap-12 py-14">
                            <span>Signed total for {data ? merchant : '—'}</span>
                            <span>{data ? formatAmount(data.amount, 3) : '—'}</span>
                        </div>
                    </div>

                    ) : null}

                    <div className="flex flex-col gap-8 rounded-card bg-surface p-16 shadow-[inset_3px_0_0_#03904a]">
                        <div className="flex items-center justify-between gap-12">
                            <span className="flex items-center gap-8 font-[600] text-[16px]">
                                <span className="pop flex h-[20px] w-[20px] items-center justify-center rounded-pill bg-green text-[12px]">✓</span>
                                {isTransfer ? 'Confirmed on chain' : 'Verified receipt'}
                            </span>
                            <Tag tone="verified">{isTransfer ? 'Transfer' : 'Post-quantum'}</Tag>
                        </div>
                        <div className="text-[14px] leading-[1.45] text-soft">
                            {isTransfer
                                ? 'The account signed this transfer with ML-DSA-65 and the transfer is recorded in that transaction on Aevum.'
                                : 'Signed by the merchant with ML-DSA-65, checked against the key registered when you paid, bound to this transfer on Aevum.'}
                        </div>
                        <div className="grid grid-cols-[auto_1fr] gap-x-12 gap-y-4 text-[12px] text-muted">
                            <span>Digest</span>
                            <span className="truncate font-mono text-white" title={data?.digest}>
                                {data ? shortAddress(data.digest) : '—'}
                            </span>
                            <span>Merchant key</span>
                            <span className="truncate font-mono text-white" title={data?.signer}>
                                {data ? shortAddress(data.signer) : '—'}
                            </span>
                        </div>
                    </div>
                </div>

                <a
                    className="font-[600] text-[12px] text-red-text underline"
                    href={data ? `https://explorer-test.qday.info/tx/${data.txHash}` : '#'}
                    rel="noreferrer"
                    target="_blank"
                >
                    View transaction on Aevum ↗
                </a>
            </div>
        </Screen>
    );
}
