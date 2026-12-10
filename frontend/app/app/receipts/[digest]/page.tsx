'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMemo } from 'react';
import { Screen } from '@/components/Screen';
import { Tag } from '@/components/Tag';
import { ErrorState } from '@/components/state/ErrorState';
import { MoneyFigure } from '@/components/state/money';
import { PageSkeleton } from '@/components/state/PageSkeleton';
import { useAuthGuard } from '@/hooks/useAuth';
import { usePayees, useReceipt } from '@/hooks/queries';
import { usePageState } from '@/hooks/usePageState';
import { ApiError } from '@/lib/api';
import { formatDateTime, shortAddress } from '@/lib/format';

export default function ReceiptPage() {
    const ready = useAuthGuard();
    const params = useParams<{ digest: string }>();
    const receipt = useReceipt(params.digest);
    const payees = usePayees();
    const state = usePageState(receipt);
    const data = state.kind === 'ready' ? state.data : null;
    const merchant = useMemo(() => {
        if (!data) {
            return '';
        }
        const match = (payees.data ?? []).find((payee) => payee.merchantId === data.merchantId);
        return match?.name ?? `Registered shop #${data.merchantId}`;
    }, [payees.data, data]);

    if (!ready || state.kind === 'loading') {
        return <PageSkeleton variant="receipt" />;
    }

    if (state.kind === 'error') {
        // A missing receipt and an unreachable server are different facts: the
        // first will never work on retry, the second will.
        const missing = receipt.error instanceof ApiError && receipt.error.status === 404;
        return (
            <Screen>
                <div className="flex items-center justify-between gap-12 px-22 pt-24">
                    <Link
                        className="flex min-h-[36px] items-center justify-center rounded-button bg-transparent px-12 font-[600] text-[14px] tracking-[.4px] text-ink ring-1 ring-inset ring-outline transition hover:bg-surface active:scale-[.97]"
                        href="/app/home"
                    >
                        ← Back
                    </Link>
                    <Tag tone="none">{missing ? 'Not found' : 'Receipt'}</Tag>
                </div>
                {missing ? (
                    <div className="stg flex flex-col items-center gap-12 px-22 py-32 text-center">
                        <div className="text-[16px] font-[600]">Receipt not found</div>
                        <div className="max-w-[300px] text-[13px] leading-[1.45] text-muted">
                            This account has no receipt with id <span className="font-mono">{params.digest}</span>. Nothing is wrong with your wallet.
                        </div>
                        <Link className="b bp mt-4 w-full max-w-[300px]" href="/app/statement">Open the statement</Link>
                    </div>
                ) : (
                    <ErrorState message={state.message} onRetry={state.retry} />
                )}
            </Screen>
        );
    }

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
                    <Tag tone={data?.status === 'verified' ? 'verified' : 'none'}>{data?.status ?? 'Receipt'}</Tag>
                </div>

                <div className="stg flex flex-col gap-14">
                    <div>
                        <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-red">
                            {isTransfer ? 'Transfer receipt' : 'Merchant receipt'}
                        </div>
                        <h1 className="mt-8 font-[300] text-[30px] leading-[36px] tracking-[-.3px]">
                            {isTransfer ? shortAddress(data?.to ?? '') : merchant}
                        </h1>
                        <div className="mt-4 text-[13px] text-muted">
                            {data ? `${formatDateTime(data.blockTime)} · ${isTransfer ? 'sent by you' : 'paid by you'}` : '—'}
                        </div>
                    </div>

                    {/* `3 tUSD8`, never `3.000`: the amount goes through the one
                        formatter, and the ticker is part of the same string. */}
                    <div className="font-[300] text-[52px] leading-[1.1]">
                        <MoneyFigure micros={data?.amount ?? 0} />
                    </div>

                    {data ? (
                        <div className="rounded-card bg-surface px-16 py-4 text-[13px]">
                            <div className="flex items-center justify-between gap-12 py-14">
                                <span className="text-muted">From</span>
                                <span className="font-mono" title={data.account}>{shortAddress(data.account)}</span>
                            </div>
                            <div className="flex items-center justify-between gap-12 py-14">
                                <span className="text-muted">To</span>
                                <span className="font-mono" title={data.to}>{shortAddress(data.to)}</span>
                            </div>
                            <div className="flex items-center justify-between gap-12 py-14">
                                <span className="text-muted">Time</span>
                                <span>{formatDateTime(data.blockTime)}</span>
                            </div>
                            <div className="flex items-center justify-between gap-12 py-14">
                                <span className="text-muted">Transaction</span>
                                <a
                                    className="font-mono text-red-text underline"
                                    href={`https://explorer-test.qday.info/tx/${data.txHash}`}
                                    rel="noreferrer"
                                    target="_blank"
                                    title={data.txHash}
                                >
                                    {shortAddress(data.txHash)} ↗
                                </a>
                            </div>
                        </div>
                    ) : null}

                    <div className="flex flex-col gap-8 rounded-card bg-surface p-16 shadow-[inset_3px_0_0_#03904a]">
                        <div className="flex items-center justify-between gap-12">
                            <span className="flex items-center gap-8 font-[600] text-[16px]">
                                <span className="pop flex h-[20px] w-[20px] items-center justify-center rounded-pill bg-green text-[12px]">✓</span>
                                {isTransfer ? 'Confirmed on chain' : 'Receipt on chain'}
                            </span>
                            <Tag tone="verified">{isTransfer ? 'Transfer' : 'Post-quantum'}</Tag>
                        </div>
                        <div className="text-[14px] leading-[1.45] text-soft">
                            {isTransfer
                                ? 'The account signed this transfer with ML-DSA-65 and the transfer is recorded in that transaction on Aevum.'
                                : 'You signed this payment with ML-DSA-65. The receipt digest is recorded with the transfer in the ReceiptPaid event on Aevum.'}
                        </div>
                        <div className="grid grid-cols-[auto_1fr] gap-x-12 gap-y-4 text-[12px] text-muted">
                            <span>Receipt id</span>
                            <span className="truncate font-mono text-white" title={data?.digest}>
                                {data ? shortAddress(data.digest) : '—'}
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
