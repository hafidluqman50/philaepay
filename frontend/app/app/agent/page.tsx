'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { Sheet, Toast } from '@/components/Overlay';
import { useAuthGuard } from '@/hooks/useAuth';
import { useBills, useRevokeSession, useSession, useStatement } from '@/hooks/queries';
import { DEMO_MONTH, DEMO_NOW, formatAmount, relativeDays } from '@/lib/format';
import type { Bill } from '@/lib/types';

const MONTH = DEMO_MONTH;

const shortDate = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const usedLine = (bill: Bill, days: number): { note: string; tone: string } => {
    const renews = `renews in ${days} ${days === 1 ? 'day' : 'days'}`;
    if (!bill.lastUsedAt) {
        return { note: `No usage record · ${renews}`, tone: 'text-red-text' };
    }
    const used = Math.max(0, Math.round((DEMO_NOW.getTime() - new Date(bill.lastUsedAt).getTime()) / 86_400_000));
    if (used === 0) {
        return { note: `Used today · ${renews}`, tone: 'text-muted' };
    }
    if (used === 1) {
        return { note: `Used yesterday · ${renews}`, tone: 'text-muted' };
    }
    if (used >= 14) {
        return { note: `Not opened since ${shortDate(bill.lastUsedAt)} · ${renews}`, tone: 'text-red-text' };
    }
    return { note: `Used ${used} days ago · ${renews}`, tone: 'text-muted' };
};

export default function Agent() {
    const ready = useAuthGuard();
    const session = useSession();
    const bills = useBills();
    const statement = useStatement(MONTH);
    const [toast, setToast] = useState('');
    const [revokeOpen, setRevokeOpen] = useState(false);
    const revokeSession = useRevokeSession();
    const [revokeError, setRevokeError] = useState('');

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

    const revoked = session.data ? !session.data.active : false;
    const cap = session.data?.totalCap ?? 0;
    const spent = session.data?.spentTotal ?? 0;
    const percent = cap > 0 ? Math.round((spent / cap) * 100) : 0;
    const subscriptions = (bills.data?.bills ?? []).filter((bill) => bill.status !== 'stopped');
    const net = statement.data?.net ?? null;

    return (
        <Screen style={{ background: 'var(--pp-canvas-agent)' }}>
            <Toast message={toast} />

            <div className="flex flex-col gap-14 px-22 pt-24 leading-[1.17]">
                <div className="flex items-center justify-between gap-12">
                    <span className="font-[600] text-[18px]">Philae agent</span>
                    <span className={`font-[600] text-[12px] uppercase tracking-[.6px] ${revoked ? 'text-muted' : 'text-red-text'}`}>● {revoked ? 'Advise only' : 'Watching'}</span>
                </div>

                <Link
                    className="flex h-48 items-center gap-10 rounded-button bg-surface py-0 pr-6 pl-14 text-[16px] text-muted shadow-[inset_0_-1px_0_#666]"
                    href="/app/agent/chat"
                >
                    <span className="flex-1">Ask or tell your agent…</span>
                    <span className="flex h-[36px] w-[36px] items-center justify-center rounded-button bg-red">
                        <svg aria-hidden="true" fill="none" height="18" stroke="#fff" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" width="18">
                            <path d="M5 12h14M13 6l6 6-6 6" />
                        </svg>
                    </span>
                </Link>

                <div className="stg flex flex-col gap-14">
                    <div className="font-[300] text-[26px] leading-[32px]">
                        {net === null ? (
                            'Reading this month…'
                        ) : net < 0 ? (
                            <>You spent <span className="text-red">{formatAmount(Math.abs(net))} more</span> than you earned.</>
                        ) : (
                            <>You earned <span className="text-red">{formatAmount(net)} more</span> than you spent.</>
                        )}
                    </div>

                    <div>
                        {subscriptions.map((bill) => {
                            const line = usedLine(bill, relativeDays(bill.nextDue));
                            return (
                                <div key={bill.id} className="flex items-center justify-between gap-12 border-b border-hairline px-0 py-10">
                                    <div>
                                        <div className="font-[600] leading-[18px]">{bill.name}</div>
                                        <div className={`text-[13px] leading-[15px] ${line.tone}`}>{line.note}</div>
                                    </div>
                                    <span>{formatAmount(bill.amount, 3)}</span>
                                </div>
                            );
                        })}
                    </div>

                    <div className="rounded-card bg-surface px-16 py-14">
                        <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Standing instruction</div>
                        <div className="mt-6 text-[15px] leading-[1.5]">
                            {'"If I spend more than I earn, remind me in 3 days which subscriptions to stop."'}
                        </div>
                    </div>

                    <div className="flex flex-col gap-8 rounded-card bg-surface px-16 py-14 text-[14px] leading-[16px]">
                        <div className="flex items-center justify-between gap-12">
                            <span className="text-muted">
                                Agent may pay until {session.data ? new Date(session.data.expiresAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—'}
                            </span>
                            <span>{formatAmount(spent, 3)} of {formatAmount(cap, 2)}</span>
                        </div>
                        <div className="h-[4px] rounded-pill bg-canvas">
                            <div className="bar h-full rounded-pill bg-red" style={{ width: `${percent}%` }} />
                        </div>
                    </div>

                    {revoked ? (
                        <div className="pop rounded-card px-16 py-14 text-[14px] text-soft ring-1 ring-inset ring-outline">
                            Access revoked on Aevum. The agent can still advise, but can no longer pay.
                        </div>
                    ) : (
                        <Button onClick={() => { setRevokeError(''); setRevokeOpen(true); }}>Revoke agent access</Button>
                    )}
                </div>
            </div>

            <Sheet open={revokeOpen} onClose={() => setRevokeOpen(false)}>
                <>
                    <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-red-text">Revoke agent</div>
                    <div className="text-[18px] leading-[1.35]">The agent will stop paying anything for you, right away, on-chain. It costs you no gas.</div>
                    {revokeError ? <div className="text-[13px] leading-[1.45] text-red-text">{revokeError}</div> : null}
                    <div className="grid grid-cols-2 gap-8">
                        <Button onClick={() => setRevokeOpen(false)} tone="ghost">Cancel</Button>
                        <Button
                            onClick={async () => {
                                if (revokeSession.isPending) {
                                    return;
                                }
                                setRevokeError('');
                                try {
                                    await revokeSession.mutateAsync();
                                    setRevokeOpen(false);
                                    setToast('Agent access revoked on Aevum.');
                                } catch (reason) {
                                    setRevokeError(reason instanceof Error ? reason.message : 'Could not revoke the session');
                                }
                            }}
                        >
                            Revoke
                        </Button>
                    </div>
                </>
            </Sheet>
        </Screen>
    );
}
