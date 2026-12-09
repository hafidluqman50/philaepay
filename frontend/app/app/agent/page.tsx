'use client';

import type React from 'react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { Sheet, Toast } from '@/components/Overlay';
import { EmptyState } from '@/components/state/EmptyState';
import { ErrorState } from '@/components/state/ErrorState';
import { Money } from '@/components/state/money';
import { PageSkeleton } from '@/components/state/PageSkeleton';
import { StaleBanner } from '@/components/state/StaleBanner';
import { useAuthGuard } from '@/hooks/useAuth';
import { useBills, useFindings, useRevokeAgentSession, useRunAnalyzer, useSession, useStatement } from '@/hooks/queries';
import { usePageState } from '@/hooks/usePageState';
import { currentMonth, relativeDays } from '@/lib/format';
import { isRealThread, loadThreads, pruneEmptyThreads, type ChatThread } from '@/lib/chatStore';
import { getVaultMeta } from '@/lib/vault';
import type { Bill } from '@/lib/types';

const MONTH = currentMonth();

const shortDate = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const usedLine = (bill: Bill, days: number): { note: string; tone: string } => {
    const renews = `renews in ${days} ${days === 1 ? 'day' : 'days'}`;
    if (!bill.lastUsedAt) {
        return { note: `No usage record · ${renews}`, tone: 'text-red-text' };
    }
    const used = Math.max(0, Math.round((Date.now() - new Date(bill.lastUsedAt).getTime()) / 86_400_000));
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
    const findings = useFindings(MONTH);
    const analyzer = useRunAnalyzer();
    const revoke = useRevokeAgentSession();
    // `agent` is empty when the analyzer has nothing to report: that is the row
    // the "Analyze this month" action would create (§3.4).
    const state = usePageState([session, bills, statement, findings], {
        isEmpty: () => (findings.data ?? []).length === 0,
    });
    const [threads, setThreads] = useState<ChatThread[]>([]);
    const [toast, setToast] = useState('');
    const [revokeOpen, setRevokeOpen] = useState(false);
    const [revokeError, setRevokeError] = useState('');

    const revokeNow = async () => {
        const key = session.data?.sessionKey ?? '';
        if (!key) {
            setRevokeError('There is no session key on this account to revoke.');
            return;
        }
        setRevokeError('');
        try {
            const result = await revoke.mutateAsync(key);
            setRevokeOpen(false);
            setToast(`Revoked on Aevum · ${result.txHash.slice(0, 10)}…${result.txHash.slice(-4)}`);
        } catch (reason) {
            setRevokeError(reason instanceof Error ? reason.message : 'Could not revoke. Nothing changed.');
        }
    };

    useEffect(() => {
        const address = getVaultMeta()?.address;
        if (address) {
            pruneEmptyThreads(address);
            setThreads(loadThreads(address).filter(isRealThread).slice(0, 5));
        }
    }, []);

    useEffect(() => {
        if (!toast) {
            return;
        }
        const timer = window.setTimeout(() => setToast(''), 2600);
        return () => window.clearTimeout(timer);
    }, [toast]);

    const analyze = async () => {
        try {
            await analyzer.mutateAsync(MONTH);
            setToast('Read this month. Anything that needs you is on the home screen.');
        } catch (reason) {
            setToast(reason instanceof Error ? reason.message : 'Could not read this month.');
        }
    };

    const shell = (children: React.ReactNode) => (
        <Screen style={{ background: 'var(--pp-canvas-agent)' }}>{children}</Screen>
    );

    const head = (revoked: boolean) => (
        <div className="flex items-center justify-between gap-12">
            <span className="font-[600] text-[18px]">Philae agent</span>
            <span className={`font-[600] text-[12px] uppercase tracking-[.6px] ${revoked ? 'text-muted' : 'text-red-text'}`}>
                ● {revoked ? 'Advise only' : 'Watching'}
            </span>
        </div>
    );

    const ask = (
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
    );

    const history =
        threads.length === 0 ? null : (
            <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-12">
                    <span className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Your chats</span>
                    <Link className="text-[12px] font-[600] text-red" href="/app/agent/chat?new=1">
                        New chat
                    </Link>
                </div>
                {threads.map((thread) => (
                    <Link
                        className="flex items-center justify-between gap-12 rounded-card bg-surface px-14 py-12 text-[14px]"
                        href={`/app/agent/chat?t=${thread.id}`}
                        key={thread.id}
                    >
                        <span className="min-w-0 flex-1 truncate">{thread.title}</span>
                        <span className="text-[12px] text-muted">{relativeDays(new Date(thread.updatedAt).toISOString()) === 0 ? 'today' : shortDate(new Date(thread.updatedAt).toISOString())}</span>
                    </Link>
                ))}
            </div>
        );

    if (!ready || state.kind === 'loading') {
        return <PageSkeleton variant="agent" />;
    }

    if (state.kind === 'error') {
        return shell(
            <>
                <div className="px-22 pt-24">{head(false)}</div>
                <ErrorState message={state.message} onRetry={state.retry} />
            </>,
        );
    }

    if (state.kind === 'empty') {
        return shell(
            <>
                <Toast message={toast} />
                <div className="flex flex-col gap-14 px-22 pt-24 leading-[1.17]">
                    {head(!(session.data?.active ?? false))}
                    {ask}
                    {history}
                    <EmptyState
                        action={
                            <button className="b bp w-full" disabled={analyzer.isPending} onClick={analyze} type="button">
                                {analyzer.isPending ? 'Reading this month…' : 'Analyze this month'}
                            </button>
                        }
                        hint="The agent reads your receipts and flags a subscription you stopped using. Running it is free."
                        reason={state.reason}
                        title="No findings yet"
                    />
                </div>
            </>,
        );
    }

    const revoked = session.data ? !session.data.active : false;
    const cap = session.data?.totalCap ?? 0;
    const spent = session.data?.spentTotal ?? 0;
    const percent = cap > 0 ? Math.round((spent / cap) * 100) : 0;
    const subscriptions = (bills.data?.bills ?? []).filter((bill) => bill.status !== 'stopped');
    const net = statement.data?.net ?? null;

    return shell(
        <>
            <Toast message={toast} />
            {state.stale ? <StaleBanner onRetry={state.retry} /> : null}

            <div className="flex flex-col gap-14 px-22 pt-24 leading-[1.17]">
                {head(revoked)}
                {ask}
                {history}

                <div className="stg flex flex-col gap-14">
                    <div className="font-[300] text-[26px] leading-[32px]">
                        {net === null ? (
                            'Reading this month…'
                        ) : net < 0 ? (
                            <>You spent <span className="text-red"><Money micros={Math.abs(net)} tone="red" /></span> more than you earned.</>
                        ) : (
                            <>You earned <span className="text-red"><Money micros={net} tone="red" /></span> more than you spent.</>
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
                                    <span><Money micros={bill.amount} /></span>
                                </div>
                            );
                        })}
                    </div>

                    <div className="flex flex-col gap-8 rounded-card bg-surface px-16 py-14 text-[14px] leading-[16px]">
                        <div className="flex items-center justify-between gap-12">
                            <span className="text-muted">
                                Agent may pay until {session.data ? new Date(session.data.expiresAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—'}
                            </span>
                            <span><Money micros={spent} /> of <Money micros={cap} /></span>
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
                    <div className="text-[13px] leading-[1.45] text-muted">
                        You sign the revoke on this device. The relayer only pays gas, so nothing can be revoked without you.
                    </div>
                    {revokeError ? <div className="text-[13px] leading-[1.45] text-red-text">{revokeError}</div> : null}
                    <div className="grid grid-cols-2 gap-8">
                        <Button disabled={revoke.isPending} onClick={() => setRevokeOpen(false)} tone="ghost">Cancel</Button>
                        <Button disabled={revoke.isPending} loading={revoke.isPending} onClick={() => void revokeNow()}>
                            {revoke.isPending ? 'Signing and revoking…' : 'Sign and revoke'}
                        </Button>
                    </div>
                </>
            </Sheet>
        </>,
    );
}
