'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Screen } from '@/components/Screen';
import { Toast } from '@/components/Overlay';
import { EmptyState } from '@/components/state/EmptyState';
import { ErrorState } from '@/components/state/ErrorState';
import { Money } from '@/components/state/money';
import { PageSkeleton } from '@/components/state/PageSkeleton';
import { StaleBanner } from '@/components/state/StaleBanner';
import { useAuthGuard } from '@/hooks/useAuth';
import {
    useAcceptSubscription,
    useBills,
    useCreateDecision,
    useCreateGrant,
    useDetectSubscriptions,
    useGrants,
    useRevokeGrant,
} from '@/hooks/queries';
import { usePageState } from '@/hooks/usePageState';
import { useActivity, useLabelTransfer } from '@/hooks/queries';
import { LabelSheet } from '@/components/payments/LabelSheet';
import { formatToken, relativeDays } from '@/lib/format';
import type { Bill, PaymentGrant, SubscriptionCandidate } from '@/lib/types';

const shortDate = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const stopButton = 'flex min-h-48 items-center justify-center gap-8 rounded-button bg-transparent px-16 font-[600] text-[14px] tracking-[.4px] text-ink shadow-[inset_0_0_0_1px_#666] transition hover:bg-surface active:scale-[.97]';

/** How long a standing authorization lasts when the owner turns one on. */
const GRANT_DAYS = 30;

const liveGrant = (grants: PaymentGrant[], billId: string): PaymentGrant | null =>
    grants.find((grant) => grant.billId === billId && !grant.revokedAt && new Date(grant.expiresAt).getTime() > Date.now()) ?? null;

export default function Bills() {
    const ready = useAuthGuard();
    const bills = useBills();
    const grants = useGrants();
    const detect = useDetectSubscriptions();
    const accept = useAcceptSubscription();
    const createGrant = useCreateGrant();
    const revokeGrant = useRevokeGrant();
    const decision = useCreateDecision();
    const activity = useActivity(20);
    const labelTransfer = useLabelTransfer();
    const [labelTarget, setLabelTarget] = useState<{ id: number; payee: string; amount: number } | null>(null);
    const [labelError, setLabelError] = useState('');
    const state = usePageState(bills, { isEmpty: (data) => data.bills.length === 0 });
    const [open, setOpen] = useState('');
    const [toast, setToast] = useState('');
    const [busy, setBusy] = useState('');
    const [tracked, setTracked] = useState<Record<number, Bill>>({});

    useEffect(() => {
        if (!toast) {
            return;
        }
        const timer = window.setTimeout(() => setToast(''), 2600);
        return () => window.clearTimeout(timer);
    }, [toast]);

    useEffect(() => {
        if (ready) {
            detect.mutate(undefined, { onError: () => undefined });
        }
        // One detection run per visit: it reads verified receipts and writes nothing.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ready]);

    const grantList = useMemo(() => grants.data ?? [], [grants.data]);
    const untracked = useMemo(
        () => (detect.data ?? []).filter((candidate) => !candidate.existing && !tracked[candidate.merchantId]),
        [detect.data, tracked],
    );

    const toggle = async (bill: Bill) => {
        setBusy(bill.id);
        try {
            const live = liveGrant(grantList, bill.id);
            if (live) {
                await revokeGrant.mutateAsync(live.id);
                setToast('Standing permission withdrawn. The agent will ask first.');
                return;
            }

            const expiresAt = new Date(Date.now() + GRANT_DAYS * 86_400_000);
            const grant = await createGrant.mutateAsync({ billId: bill.id, cap: bill.amount, expiresAt });
            setToast(`Allowed up to ${formatToken(grant.cap)} until ${shortDate(grant.expiresAt)}.`);
        } catch (reason) {
            setToast(reason instanceof Error ? reason.message : 'Could not change the standing permission.');
        } finally {
            setBusy('');
        }
    };

    const stop = async (id: string, name: string) => {
        setBusy(id);
        try {
            await decision.mutateAsync({ billId: id, action: 'stop' });
            setToast(`${name} stopped. No more charges.`);
        } catch (reason) {
            setToast(reason instanceof Error ? reason.message : 'Could not record the decision.');
        } finally {
            setBusy('');
        }
    };

    // Only a payment that exists as a row can be labeled: id 0 is a chain-only
// entry the label endpoint would answer with 404.
    const labelable = (activity.data ?? []).filter((item) => item.kind === 'out' && !item.labelKind && item.id > 0);

    const saveLabel = async (input: { kind: 'recurring' | 'one_time'; intervalDays?: number }) => {
        if (!labelTarget) {
            return;
        }
        setLabelError('');
        try {
            await labelTransfer.mutateAsync({ id: labelTarget.id, ...input });
            setLabelTarget(null);
            setToast(input.kind === 'recurring' ? 'Bill created from this payment.' : 'Saved as one-time.');
        } catch (reason) {
            setLabelError(reason instanceof Error ? reason.message : 'Could not save the label.');
        }
    };

    const track = async (candidate: SubscriptionCandidate) => {
        setBusy(`merchant-${candidate.merchantId}`);
        try {
            const bill = await accept.mutateAsync({
                merchantId: candidate.merchantId,
                amount: candidate.amount,
                intervalDays: candidate.intervalDays,
                nextDue: candidate.nextDue,
                name: candidate.name,
            });
            setTracked((current) => ({ ...current, [candidate.merchantId]: bill }));
            setToast(`${bill.name} is tracked now.`);
        } catch (reason) {
            setToast(reason instanceof Error ? reason.message : 'Could not track this subscription.');
        } finally {
            setBusy('');
        }
    };

    if (!ready || state.kind === 'loading') {
        return <PageSkeleton variant="bills" />;
    }

    if (state.kind === 'error') {
        return (
            <Screen>
                <div className="px-22 pt-24">
                    <Head />
                </div>
                <ErrorState message={state.message} onRetry={state.retry} />
            </Screen>
        );
    }

    if (state.kind === 'empty') {
        return (
            <Screen>
                <div className="flex flex-col gap-14 px-22 pt-24">
                    <Head />
                    <EmptyState
                        action={<Link className="b bp" href="/app/merchant/register">Register a merchant</Link>}
                        hint="A subscription appears here once a merchant records the first charge."
                        reason={state.reason}
                        title="No bills yet"
                    />
                </div>
            </Screen>
        );
    }

    const data = state.data;

    return (
        <Screen>
            <Toast message={toast} />
            {state.stale ? <StaleBanner onRetry={state.retry} /> : null}
            <div className="flex flex-col gap-14 px-22 pt-24">
                <Head />

                <div className="stg flex flex-col gap-14">
                    <div className="grid grid-cols-2 gap-8">
                        <div className="rounded-card bg-surface p-12">
                            <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Per month</div>
                            <div className="font-[300] text-[20px]"><Money micros={data.summary.perMonth} /></div>
                        </div>
                        <div className="rounded-card bg-surface p-12">
                            <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Next 7 days</div>
                            <div className="font-[300] text-[20px]"><Money micros={data.summary.nextSeven} /></div>
                        </div>
                    </div>

                    {data.bills.map((bill) => {
                        const expanded = open === bill.id;
                        const stopped = bill.status === 'stopped';
                        const days = relativeDays(bill.nextDue);
                        const grant = liveGrant(grantList, bill.id);
                        const allowed = Boolean(grant) && !stopped;
                        const cycle = stopped ? 0 : Math.round(100 - (Math.min(days, 30) / 30) * 100);
                        const lastUsed = bill.lastUsedAt;
                        const unusedDays = lastUsed ? Math.max(0, Math.round((Date.now() - new Date(lastUsed).getTime()) / 86_400_000)) : 0;
                        const meta = lastUsed && unusedDays >= 14 ? `Not opened since ${shortDate(lastUsed)}` : bill.category === 4 ? 'Utility bill · monthly' : `Subscription · every ${bill.intervalDays} days`;
                        const next = stopped ? 'Stopped by you · no more charges' : `Renews ${shortDate(bill.nextDue)} · in ${days} days`;
                        const status = stopped ? 'Stopped' : allowed ? 'Autopay' : 'Ask me first';
                        const statusColor = stopped ? 'text-muted' : allowed ? 'text-green-text' : 'text-red-text';
                        const edge = stopped ? 'shadow-[inset_3px_0_0_#303030]' : days <= 4 ? 'shadow-[inset_3px_0_0_#da291c]' : 'shadow-[inset_3px_0_0_#666]';
                        const edgeBar = stopped ? 'bg-surface' : days <= 4 ? 'bg-red' : 'bg-outline';
                        return (
                            <div key={bill.id} className={`overflow-hidden rounded-card bg-sheet ${edge}`}>
                                <button className="flex w-full cursor-pointer items-start justify-between gap-12 border-0 bg-transparent px-16 py-14 text-left text-ink" onClick={() => setOpen(expanded ? '' : bill.id)} type="button">
                                    <div className="flex min-w-0 flex-1 flex-col gap-4">
                                        <div className="flex items-center justify-between gap-12">
                                            <span className="font-[600] text-[15px]">{bill.name}</span>
                                            <span className="font-[600] text-[16px]">{stopped ? '—' : <Money micros={bill.amount} />}</span>
                                        </div>
                                        <div className="flex items-center justify-between gap-12 text-[13px] text-muted">
                                            <span>{meta}</span>
                                            <span className={statusColor}>{status}</span>
                                        </div>
                                        <div className="cyc mt-6">
                                            <span className={edgeBar} style={{ width: `${cycle}%` }} />
                                        </div>
                                        <div className="text-[12px] text-muted">{next}</div>
                                    </div>
                                </button>
                                {expanded ? (
                                    <div className="stg flex flex-col gap-10 border-t border-hairline px-16 pb-16">
                                        <div className="pt-12 text-[13px] text-muted">Renews every {bill.intervalDays} days, from the bill row</div>
                                        <div className="flex items-center justify-between gap-12">
                                            <div className="flex flex-col gap-2">
                                                <span className="text-[14px]">Allow this bill to renew automatically</span>
                                                <span className="text-[12px] text-muted">
                                                    {grant
                                                        ? `Up to ${formatToken(grant.cap)} until ${shortDate(grant.expiresAt)}`
                                                        : `Up to ${formatToken(bill.amount)} for ${GRANT_DAYS} days, signed on this device`}
                                                </span>
                                            </div>
                                            <button
                                                aria-label={`Standing permission for ${bill.name}`}
                                                aria-pressed={allowed}
                                                className="sw"
                                                disabled={busy === bill.id || stopped}
                                                onClick={() => void toggle(bill)}
                                                style={{ background: allowed ? '#03904a' : '#303030' }}
                                                type="button"
                                            >
                                                <span style={{ transform: allowed ? 'translateX(18px)' : 'none' }} />
                                            </button>
                                        </div>
                                        <Link className="flex min-h-[36px] items-center justify-center rounded-button px-12 font-[600] text-[13px] tracking-[.4px] text-muted shadow-[inset_0_0_0_1px_#666]" href={`/app/merchant/${bill.merchantId}`}>
                                            Show merchant QR
                                        </Link>
                                        {stopped ? null : (
                                            <button className={stopButton} disabled={busy === bill.id} onClick={() => stop(bill.id, bill.name)} type="button">
                                                Stop this subscription
                                            </button>
                                        )}
                                    </div>
                                ) : null}
                            </div>
                        );
                    })}

                    {untracked.length > 0 ? (
                        <div className="flex flex-col gap-10">
                            <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Detected, not tracked</div>
                            {untracked.map((candidate) => (
                                <div key={`candidate-${candidate.merchantId}`} className="flex flex-col gap-8 rounded-card bg-sheet p-14 shadow-[inset_3px_0_0_#da291c]">
                                    <div className="flex items-center justify-between gap-12">
                                        <span className="font-[600] text-[15px]">{candidate.name}</span>
                                        <span className="font-[600] text-[15px]"><Money micros={candidate.amount} /></span>
                                    </div>
                                    <div className="text-[13px] text-muted">
                                        {candidate.occurrences} verified receipts every ~{candidate.intervalDays} days · last {shortDate(candidate.lastPaidAt)}
                                    </div>
                                    <button
                                        className="flex min-h-[40px] items-center justify-center rounded-button bg-red px-16 font-[600] text-[14px] tracking-[.4px] text-white transition active:scale-[.97]"
                                        disabled={busy === `merchant-${candidate.merchantId}` || accept.isPending}
                                        onClick={() => void track(candidate)}
                                        type="button"
                                    >
                                        Track this subscription
                                    </button>
                                </div>
                            ))}
                        </div>
                    ) : null}

                    {labelable.length > 0 ? (
                        <div className="flex flex-col gap-10">
                            <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Payments to label</div>
                            {labelable.slice(0, 5).map((item) => (
                                <div className="flex items-center justify-between gap-12 rounded-card bg-sheet p-14" key={item.id}>
                                    <div className="min-w-0">
                                        <div className="truncate text-[15px] font-[600]">{item.counterparty}</div>
                                        <div className="text-[12px] text-muted"><Money micros={item.amount} /></div>
                                    </div>
                                    <button
                                        className="flex min-h-[36px] items-center justify-center rounded-button px-12 text-[13px] font-[600] text-muted shadow-[inset_0_0_0_1px_#666]"
                                        onClick={() => { setLabelError(''); setLabelTarget({ id: item.id, payee: item.counterparty, amount: item.amount }); }}
                                        type="button"
                                    >
                                        Label
                                    </button>
                                </div>
                            ))}
                        </div>
                    ) : null}
                </div>
            </div>

            <LabelSheet
                amountText={labelTarget ? `${formatToken(labelTarget.amount)} tUSD8` : ''}
                busy={labelTransfer.isPending}
                error={labelError}
                onClose={() => setLabelTarget(null)}
                onSave={(input) => void saveLabel(input)}
                open={Boolean(labelTarget)}
                payee={labelTarget?.payee ?? ''}
            />
        </Screen>
    );
}

function Head() {
    return (
        <div className="flex items-center justify-between gap-12">
            <span className="font-[600] text-[18px]">Bills</span>
            <span className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Running</span>
        </div>
    );
}
