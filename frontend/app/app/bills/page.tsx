'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Screen } from '@/components/Screen';
import { Toast } from '@/components/Overlay';
import { useAuthGuard } from '@/hooks/useAuth';
import { useActivity, useBills, useCreateDecision, useSetAutopay } from '@/hooks/queries';
import { DEMO_NOW, relativeDays } from '@/lib/format';
import type { ActivityItem, Bill } from '@/lib/types';

const threeDecimals = (value: number) => (value / 1_000_000).toFixed(3);

const shortDate = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const shortMonth = (value: string) => new Date(value).toLocaleDateString('en-US', { month: 'short' });

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

const chargesFor = (bill: Bill, activity: ActivityItem[]): ActivityItem[] =>
    activity
        .filter((item) => {
            if (item.kind !== 'out' || item.status !== 'verified') {
                return false;
            }
            const billName = normalize(bill.name);
            const counterparty = normalize(item.counterparty);
            return billName.length > 2 && counterparty.length > 2 && (billName.includes(counterparty) || counterparty.includes(billName));
        })
        .sort((left, right) => new Date(right.time).getTime() - new Date(left.time).getTime())
        .slice(0, 3);

const stopButton = 'flex min-h-48 items-center justify-center gap-8 rounded-button bg-transparent px-16 font-[600] text-[14px] tracking-[.4px] text-ink shadow-[inset_0_0_0_1px_#666] transition hover:bg-surface active:scale-[.97]';

export default function Bills() {
    const ready = useAuthGuard();
    const bills = useBills();
    const activity = useActivity(100);
    const autopay = useSetAutopay();
    const decision = useCreateDecision();
    const [open, setOpen] = useState('');
    const [toast, setToast] = useState('');
    const [busy, setBusy] = useState('');

    useEffect(() => {
        if (!toast) {
            return;
        }
        const timer = window.setTimeout(() => setToast(''), 2600);
        return () => window.clearTimeout(timer);
    }, [toast]);

    if (!ready) {
        return null;
    }

    const toggle = async (id: string, enabled: boolean) => {
        setBusy(id);
        try {
            await autopay.mutateAsync({ billId: id, enabled });
            setToast(enabled ? 'Autopay on. The agent will pay this bill.' : 'Autopay off. The agent will ask first.');
        } catch (reason) {
            setToast(reason instanceof Error ? reason.message : 'Could not change autopay.');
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

    return (
        <Screen>
            <Toast message={toast} />
            <div className="flex flex-col gap-14 px-22 pt-24">
                <div className="flex items-center justify-between gap-12">
                    <span className="font-[600] text-[18px]">Bills</span>
                    <span className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Running</span>
                </div>

                <div className="stg flex flex-col gap-14">
                    <div className="grid grid-cols-2 gap-8">
                        <div className="rounded-card bg-surface p-12">
                            <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Per month</div>
                            <div className="font-[300] text-[28px]">{threeDecimals(bills.data?.summary.perMonth ?? 0)}</div>
                        </div>
                        <div className="rounded-card bg-surface p-12">
                            <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Next 7 days</div>
                            <div className="font-[300] text-[28px]">{threeDecimals(bills.data?.summary.nextSeven ?? 0)}</div>
                        </div>
                    </div>

                    {bills.data?.bills.map((bill) => {
                        const expanded = open === bill.id;
                        const stopped = bill.status === 'stopped';
                        const days = relativeDays(bill.nextDue);
                        const autopayOn = bill.autopay && !stopped;
                        const cycle = stopped ? 0 : Math.round(100 - (Math.min(days, 30) / 30) * 100);
                        const charges = chargesFor(bill, activity.data ?? []);
                        const lastUsed = bill.lastUsedAt;
                        const unusedDays = lastUsed ? Math.max(0, Math.round((DEMO_NOW.getTime() - new Date(lastUsed).getTime()) / 86_400_000)) : 0;
                        const meta = lastUsed && unusedDays >= 14 ? `Not opened since ${shortDate(lastUsed)}` : bill.category === 4 ? 'Utility bill · monthly' : 'Subscription · monthly';
                        const next = stopped ? 'Stopped by you · no more charges' : `Renews ${shortDate(bill.nextDue)} · in ${days} days`;
                        const status = stopped ? 'Stopped' : autopayOn ? 'Autopay' : 'Ask me first';
                        const statusColor = stopped ? 'text-muted' : autopayOn ? 'text-green-text' : 'text-red-text';
                        const edge = stopped ? 'shadow-[inset_3px_0_0_#303030]' : days <= 4 ? 'shadow-[inset_3px_0_0_#da291c]' : 'shadow-[inset_3px_0_0_#666]';
                        const edgeBar = stopped ? 'bg-surface' : days <= 4 ? 'bg-red' : 'bg-outline';
                        return (
                            <div key={bill.id} className={`overflow-hidden rounded-card bg-sheet ${edge}`}>
                                <button className="flex w-full cursor-pointer items-start justify-between gap-12 border-0 bg-transparent px-16 py-14 text-left text-ink" onClick={() => setOpen(expanded ? '' : bill.id)} type="button">
                                    <div className="flex min-w-0 flex-1 flex-col gap-4">
                                        <div className="flex items-center justify-between gap-12">
                                            <span className="font-[600] text-[15px]">{bill.name}</span>
                                            <span className="font-[600] text-[16px]">{stopped ? '—' : threeDecimals(bill.amount)}</span>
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
                                        <div className="pt-12 text-[13px] text-muted">Last 3 charges, from verified receipts</div>
                                        <div className="flex gap-8">
                                            {[0, 1, 2].map((index) => {
                                                const charge = charges[index];
                                                return (
                                                    <span key={index} className="flex-1 rounded-[4px] bg-surface p-8 text-center text-[13px]">
                                                        <span className="block text-[11px] text-muted">{charge ? shortMonth(charge.time) : '—'}</span>
                                                        {charge ? threeDecimals(charge.amount) : '—'}
                                                    </span>
                                                );
                                            })}
                                        </div>
                                        <div className="flex items-center justify-between gap-12">
                                            <span className="text-[14px]">Agent pays automatically</span>
                                            <button
                                                aria-label={`Autopay ${bill.name}`}
                                                aria-pressed={autopayOn}
                                                className="sw"
                                                disabled={busy === bill.id}
                                                onClick={() => toggle(bill.id, !bill.autopay)}
                                                style={{ background: autopayOn ? '#03904a' : '#303030' }}
                                                type="button"
                                            >
                                                <span style={{ transform: autopayOn ? 'translateX(18px)' : 'none' }} />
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
                </div>
            </div>
        </Screen>
    );
}
