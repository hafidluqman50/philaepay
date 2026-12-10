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
import { useBills, useFindings, useGrantAgentSession, useMerchants, useRevokeAgentSession, useRunAnalyzer, useSession, useStatement } from '@/hooks/queries';
import { usePageState } from '@/hooks/usePageState';
import { micros } from '@/components/pay/money';
import { currentMonth, relativeDays, shortAddress } from '@/lib/format';
import { isRealThread, loadThreads, pruneEmptyThreads, type ChatThread } from '@/lib/chatStore';
import { getVaultMeta } from '@/lib/vault';
import type { Bill } from '@/lib/types';

const MONTH = currentMonth();

const shortDate = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** A date input value `days` ahead, so the default expiry is 30 days (§6). */
const dateAhead = (days: number): string => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

/** The chosen day, ended, in the shape the grant carries. */
const endOfDay = (date: string): Date => new Date(`${date}T23:59:59Z`);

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
    const grant = useGrantAgentSession();
    // The allowlist is the same registry list the pay screen reads, so a merchant
    // the agent may pay is one the owner can already pay (§6, D-1/D-3).
    const merchants = useMerchants();
    // `agent` is empty when the analyzer has nothing to report: that is the row
    // the "Analyze this month" action would create (§3.4).
    const state = usePageState([session, bills, statement, findings], {
        isEmpty: () => (findings.data ?? []).length === 0,
    });
    const [threads, setThreads] = useState<ChatThread[]>([]);
    const [toast, setToast] = useState('');
    const [revokeOpen, setRevokeOpen] = useState(false);
    const [revokeError, setRevokeError] = useState('');
    const [grantOpen, setGrantOpen] = useState(false);
    const [grantError, setGrantError] = useState('');
    const [grantTx, setGrantTx] = useState('');
    const [perPaymentText, setPerPaymentText] = useState('');
    const [dailyText, setDailyText] = useState('');
    const [totalText, setTotalText] = useState('');
    const [merchantIDs, setMerchantIDs] = useState<number[]>([]);
    const [expiry, setExpiry] = useState(() => dateAhead(30));

    const revokeNow = async () => {
        const key = session.data?.agentKeyHash || session.data?.sessionKey || '';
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

    const payeeItems = (merchants.data ?? []).map((merchant) => ({
        merchantId: merchant.merchantId,
        name: merchant.name,
        to: merchant.payout,
        category: merchant.category,
    }));
    const perPaymentCap = micros(perPaymentText);
    const dailyCap = micros(dailyText);
    const totalCap = micros(totalText);
    // The mask the router checks per payment: the categories of the merchants the
    // owner ticked, so the allowlist and the category bits cannot disagree.
    const categoryMask = payeeItems
        .filter((payee) => merchantIDs.includes(payee.merchantId))
        .reduce((mask, payee) => mask | (1 << payee.category), 0);
    const capsOrdered = perPaymentCap > 0 && perPaymentCap <= dailyCap && perPaymentCap <= totalCap;
    const canGrant =
        Boolean(session.data?.agentKeyHash || session.data?.sessionKey) &&
        capsOrdered &&
        dailyCap > 0 &&
        totalCap > 0 &&
        merchantIDs.length > 0 &&
        categoryMask > 0 &&
        endOfDay(expiry).getTime() > Date.now();

    const grantNow = async () => {
        setGrantError('');
        try {
            const result = await grant.mutateAsync({
                limits: {
                    perPaymentCap,
                    dailyCap,
                    totalCap,
                    categoryMask,
                    expiresAt: endOfDay(expiry).toISOString(),
                    merchantIds: merchantIDs,
                },
                key: session.data?.agentKeyHash || session.data?.sessionKey || '',
            });
            setGrantTx(result.txHash);
        } catch (reason) {
            setGrantError(reason instanceof Error ? reason.message : 'Could not grant. Nothing changed.');
        }
    };

    const toggleMerchant = (merchantID: number) => {
        setMerchantIDs((current) =>
            current.includes(merchantID) ? current.filter((id) => id !== merchantID) : [...current, merchantID],
        );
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

    const revoked = session.data ? !session.data.active : false;
    const cap = session.data?.totalCap ?? 0;
    const spent = session.data?.spentTotal ?? 0;
    const percent = cap > 0 ? Math.round((spent / cap) * 100) : 0;

    const sessionCard = (
        <div className="flex flex-col gap-8 rounded-card bg-surface px-16 py-14 text-[14px] leading-[16px]">
            {session.data?.active ? (
                <>
                    <div className="flex items-center justify-between gap-12">
                        <span className="text-muted">
                            Agent may pay until {session.data ? new Date(session.data.expiresAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—'}
                        </span>
                        <span><Money micros={spent} /> of <Money micros={cap} /></span>
                    </div>
                    <div className="h-[4px] rounded-pill bg-canvas">
                        <div className="bar h-full rounded-pill bg-red" style={{ width: `${percent}%` }} />
                    </div>
                </>
            ) : (
                <div className="flex items-center justify-between gap-12">
                    <span className="text-muted">No session</span>
                    <button
                        className="text-[13px] font-[600] text-red"
                        onClick={() => {
                            setGrantError('');
                            setGrantTx('');
                            setGrantOpen(true);
                        }}
                        type="button"
                    >
                        Allow the agent to pay
                    </button>
                </div>
            )}
        </div>
    );

    const grantSheet = (
        <Sheet open={grantOpen} onClose={() => setGrantOpen(false)}>
            <>
                <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-red-text">Agent session</div>
                <div className="text-[18px] leading-[1.35]">Set what the agent may spend and which merchants it may pay.</div>
                <div className="text-[13px] leading-[1.45] text-muted">
                    You sign this on this device. The relayer only pays gas, so no session can exist without you.
                </div>

                {grantTx ? (
                    <div className="flex flex-col gap-10 rounded-card bg-surface px-16 py-14 text-[13px] leading-[1.45]">
                        <span className="ey">Granted on Aevum</span>
                        <span className="mono break-words">{grantTx}</span>
                        <Button onClick={() => { setGrantTx(''); setGrantOpen(false); }}>Done</Button>
                    </div>
                ) : (
                    <>
                        <div className="ey">Caps, tUSD8</div>
                        <div className="flex flex-col gap-8">
                            <label className="flex items-center justify-between gap-12 rounded-card bg-surface px-14 py-12 text-[13px] text-muted">
                                Per payment
                                <input
                                    className="in w-[120px] text-right"
                                    inputMode="decimal"
                                    onChange={(event) => setPerPaymentText(event.target.value.replace(/[^\d.]/g, ''))}
                                    placeholder="0"
                                    value={perPaymentText}
                                />
                            </label>
                            <label className="flex items-center justify-between gap-12 rounded-card bg-surface px-14 py-12 text-[13px] text-muted">
                                Per day
                                <input
                                    className="in w-[120px] text-right"
                                    inputMode="decimal"
                                    onChange={(event) => setDailyText(event.target.value.replace(/[^\d.]/g, ''))}
                                    placeholder="0"
                                    value={dailyText}
                                />
                            </label>
                            <label className="flex items-center justify-between gap-12 rounded-card bg-surface px-14 py-12 text-[13px] text-muted">
                                In total
                                <input
                                    className="in w-[120px] text-right"
                                    inputMode="decimal"
                                    onChange={(event) => setTotalText(event.target.value.replace(/[^\d.]/g, ''))}
                                    placeholder="0"
                                    value={totalText}
                                />
                            </label>
                        </div>

                        <div className="ey">Merchants</div>
                        <div className="flex flex-col">
                            {payeeItems.length === 0 ? (
                                <div className="text-[13px] text-muted">
                                    {merchants.isPending
                                        ? 'Reading the registry…'
                                        : merchants.isError
                                          ? 'The registry could not be read.'
                                          : 'No registered merchant is known yet.'}
                                </div>
                            ) : (
                                payeeItems.map((payee) => (
                                    <label className="flex items-center justify-between gap-12 border-b border-hairline py-10 text-[14px]" key={payee.merchantId}>
                                        <span className="flex min-w-0 items-center gap-10">
                                            <input
                                                checked={merchantIDs.includes(payee.merchantId)}
                                                className="h-[18px] w-[18px] accent-red"
                                                onChange={() => toggleMerchant(payee.merchantId)}
                                                type="checkbox"
                                            />
                                            <span className="min-w-0">
                                                <span className="block truncate font-[600] leading-[16px]">{payee.name}</span>
                                                <span className="block text-[12px] text-muted">
                                                    {shortAddress(payee.to)} · category {payee.category}
                                                </span>
                                            </span>
                                        </span>
                                    </label>
                                ))
                            )}
                        </div>

                        <label className="flex items-center justify-between gap-12 rounded-card bg-surface px-14 py-12 text-[13px] text-muted">
                            Expires
                            <input
                                className="in w-[150px] text-right"
                                min={dateAhead(0)}
                                onChange={(event) => setExpiry(event.target.value)}
                                type="date"
                                value={expiry}
                            />
                        </label>

                        {grantError ? <div className="text-[13px] leading-[1.45] text-red-text">{grantError}</div> : null}

                        <Button disabled={!canGrant} loading={grant.isPending} onClick={() => void grantNow()}>
                            {grant.isPending ? 'Signing and granting…' : 'Allow the agent to pay'}
                        </Button>
                    </>
                )}
            </>
        </Sheet>
    );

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
                    {sessionCard}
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
                {grantSheet}
            </>,
        );
    }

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

                    {sessionCard}


                    {revoked ? (
                        <div className="pop rounded-card px-16 py-14 text-[14px] text-soft ring-1 ring-inset ring-outline">
                            Access revoked on Aevum. The agent can still advise, but can no longer pay.
                        </div>
                    ) : (
                        <Button onClick={() => { setRevokeError(''); setRevokeOpen(true); }}>Revoke agent access</Button>
                    )}
                </div>
            </div>

            {grantSheet}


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
