'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AccountSwitcher } from '@/components/AccountSwitcher';
import { DebitCard } from '@/components/DebitCard';
import { Screen } from '@/components/Screen';
import { Toast } from '@/components/Overlay';
import { EmptyState } from '@/components/state/EmptyState';
import { ErrorState } from '@/components/state/ErrorState';
import { Money } from '@/components/state/money';
import { PageSkeleton } from '@/components/state/PageSkeleton';
import { StaleBanner } from '@/components/state/StaleBanner';
import { useAuthGuard, useLogout } from '@/hooks/useAuth';
import { useAccount, useAccountStatus, useActivity, useDecide, useFindings, useSession, useStatement } from '@/hooks/queries';
import { usePageState } from '@/hooks/usePageState';
import { currentMonth, formatToken, relativeTime, shortAddress } from '@/lib/format';
import { PRIMARY_ADDRESS_INDEX_KEY } from '@/lib/recovery';

const MONTH = currentMonth();

const CARD_STEP = 312;

const primary = 'flex min-h-48 items-center justify-center gap-8 rounded-button px-16 font-[600] text-[14px] tracking-[.4px] transition active:scale-[.97]';

const ghost = 'flex min-h-48 items-center justify-center gap-8 rounded-button bg-transparent px-16 font-[600] text-[14px] tracking-[.4px] text-ink shadow-[inset_0_0_0_1px_#666] transition hover:bg-surface active:scale-[.97]';

const recentRow = 'flex w-full cursor-pointer items-center justify-between gap-12 border-b border-hairline py-14 text-left transition hover:bg-sheet';

const longMonth = (value: string) => {
    const [year, month] = value.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-US', { month: 'long' });
};

export default function Home() {
    const ready = useAuthGuard();
    const router = useRouter();
    const account = useAccount();
    const activity = useActivity(20);
    const session = useSession();
    const findings = useFindings(MONTH);
    const statement = useStatement(MONTH);
    const decision = useDecide();
    const logout = useLogout();
    // `home` decides what counts as empty for itself: no account is the fact the
    // user can act on, not a short activity list.
    const state = usePageState([account, activity], { isEmpty: (data) => !data.address });
    const [toast, setToast] = useState('');
    const [cardIdx, setCardIdx] = useState(0);
    const [accountsOpen, setAccountsOpen] = useState(false);
    const rail = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!toast) {
            return;
        }
        const timer = window.setTimeout(() => setToast(''), 2600);
        return () => window.clearTimeout(timer);
    }, [toast]);

    const finding = findings.data?.find((item) => item.kind === 'unused_subscription');
    const handleDecision = async (action: 'stop' | 'keep') => {
        if (!finding) {
            return;
        }
        try {
            await decision.mutateAsync({ decisionId: finding.decisionId, action });
            setToast(action === 'stop' ? 'Stopped. No more charges.' : 'Kept. I will ask again next month.');
        } catch (reason) {
            setToast(reason instanceof Error ? reason.message : 'Could not record the decision.');
        }
    };

    const onCardScroll = () => {
        const node = rail.current;
        if (!node) {
            return;
        }
        const index = Math.round(node.scrollLeft / CARD_STEP);
        if (index !== cardIdx) {
            setCardIdx(index);
        }
    };

    const storedIndex = typeof window === 'undefined' ? 0 : Number(window.localStorage.getItem(PRIMARY_ADDRESS_INDEX_KEY) ?? 0);
    const accountLabel = `Account ${Number.isFinite(storedIndex) ? storedIndex + 1 : 1}`;
    const accountAddress = account.data?.address ?? '';
    const verification = useAccountStatus(accountAddress);
    const verificationStatus = verification.data?.status ?? 'unknown';

    if (!ready || state.kind === 'loading') {
        return <PageSkeleton variant="home" />;
    }

    if (state.kind === 'error') {
        return (
            <Screen>
                <header className="flex items-center justify-between gap-12 px-22 pt-24">
                    <span className="font-[600] text-[18px]">Philae<span className="text-red">Pay</span></span>
                </header>
                <ErrorState message={state.message} onRetry={state.retry} />
            </Screen>
        );
    }

    if (state.kind === 'empty') {
        return (
            <Screen>
                <header className="flex items-center justify-between gap-12 px-22 pt-24">
                    <span className="font-[600] text-[18px]">Philae<span className="text-red">Pay</span></span>
                </header>
                <EmptyState
                    action={<Link className={`${primary} bg-red text-white hover:bg-red-hover`} href="/app/onboarding/seed">Create a wallet</Link>}
                    hint="An account holds your tUSD8 and signs every payment on this device."
                    reason={state.reason}
                    title="No account yet"
                />
            </Screen>
        );
    }

    const data = state.data;
    const monthLine = statement.data
        ? `${longMonth(statement.data.month)} · out ${formatToken(statement.data.out)} · in ${formatToken(statement.data.in)}`
        : '—';

    return (
        <Screen>
            <Toast message={toast} />
            {state.stale ? <StaleBanner onRetry={state.retry} /> : null}
            {verificationStatus === 'pending' || verificationStatus === 'failed' ? (
                <div className="mx-22 mt-16 flex items-start gap-10 rounded-card bg-sheet px-14 py-12 shadow-[inset_0_0_0_1px_#303030]">
                    <span className="mt-[2px] h-[8px] w-[8px] shrink-0 rounded-pill bg-muted" />
                    <div className="flex flex-col gap-2">
                        <span className="font-[600] text-[13px]">
                            {verificationStatus === 'pending' ? 'Verifying your account' : 'Account not verified yet'}
                        </span>
                        <span className="text-[12px] leading-[1.45] text-muted">
                            {verificationStatus === 'pending'
                                ? 'We are publishing the contract source to the explorer. This happens in the background and you can keep using the wallet.'
                                : 'The explorer did not confirm the source. The wallet still works; verification will be retried automatically.'}
                        </span>
                    </div>
                </div>
            ) : null}
            <div className="flex flex-col gap-16 px-22 pt-24">
                <header className="flex items-center justify-between gap-12">
                    <span className="font-[600] text-[18px]">Philae<span className="text-red">Pay</span></span>
                    <div className="flex items-center gap-10">
                        <button
                            className="cursor-pointer border-0 bg-transparent p-0 text-[12px] font-[600] tracking-[.4px] text-muted disabled:opacity-50"
                            disabled={logout.isPending}
                            onClick={() => logout.mutate()}
                            type="button"
                        >
                            Log out
                        </button>
                        <button
                            aria-label="Lock"
                            className="flex h-[32px] w-[32px] cursor-pointer items-center justify-center rounded-pill border-0 bg-surface p-0 font-[600] text-[13px] text-ink"
                            onClick={() => router.push('/app/unlock')}
                            type="button"
                        >
                            L
                        </button>
                    </div>
                </header>

                <button
                    className="flex items-center justify-between gap-12 rounded-card bg-surface px-16 py-14 text-left"
                    onClick={() => setAccountsOpen(true)}
                    type="button"
                >
                    <span className="flex min-w-0 flex-col gap-2">
                        <span className="font-[600] text-[15px]">{accountLabel}</span>
                        <span className="font-mono text-[12px] text-muted">{data.address ? shortAddress(data.address) : '—'}</span>
                    </span>
                    <span className="text-[13px] font-[600] tracking-[.4px] text-soft">Switch ›</span>
                </button>

                <div className="stg flex flex-col gap-16">
                    <div>
                        <div
                            className="-mx-22 flex snap-x snap-mandatory gap-12 overflow-x-auto px-22 pt-4 pb-8 [scroll-padding-inline:22px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                            onScroll={onCardScroll}
                            ref={rail}
                        >
                            <DebitCard balance={data.balance} address={data.address} variant="main" />
                            <DebitCard session={session.data ?? undefined} variant="agent" />
                            <DebitCard address={account.data?.address ?? ''} variant="physical" />
                        </div>
                        <div className="mt-6 flex justify-center gap-6">
                            {[0, 1, 2].map((index) => (
                                <span
                                    key={index}
                                    className={`h-4 rounded-pill transition-[width,background] duration-300 ${index === cardIdx ? 'w-18 bg-ink' : 'w-6 bg-outline'}`}
                                />
                            ))}
                        </div>
                        <div className="mt-8 text-[13px] text-muted">{monthLine}</div>
                    </div>

                    <div className="grid grid-cols-3 gap-8">
                        <Link className={`${primary} bg-red text-white hover:bg-red-hover`} href="/app/pay">Pay</Link>
                        <Link className={ghost} href="/app/receive">Receive</Link>
                        <Link className={ghost} href="/app/statement">Statement</Link>
                    </div>

                    {finding ? (
                        <div className="rounded-card bg-surface p-16 shadow-[inset_3px_0_0_#da291c]">
                            <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-red-text">From your agent</div>
                            <div className="mt-8 text-[18px] leading-[1.35]">{finding.question}</div>
                            <div className="mt-12 grid grid-cols-2 gap-8">
                                <button className={`${primary} bg-white text-canvas`} disabled={decision.isPending} onClick={() => handleDecision('stop')} type="button">Stop it</button>
                                <button className={ghost} disabled={decision.isPending} onClick={() => handleDecision('keep')} type="button">Keep</button>
                            </div>
                            <Link className="mt-10 inline-block px-0 py-4 text-[13px] font-[600] tracking-[.4px] text-soft" href="/app/agent/chat">Ask the agent why ›</Link>
                        </div>
                    ) : null}

                    <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Recent</div>

                    {activity.data?.length ? (
                        <div>
                            {activity.data.slice(0, 5).map((item, index) => {
                                const row = (
                                    <>
                                        <div>
                                            <div className="font-[600] text-[15px]">{item.counterparty}</div>
                                            <div className="text-[13px] text-muted">{relativeTime(item.time)}</div>
                                        </div>
                                        <div className="flex flex-col items-end gap-4">
                                            <span className="text-[16px]">
                                                <span className={item.kind === 'in' || item.kind === 'topup' ? 'text-green-text' : 'text-ink'}>
                                                    {item.kind === 'out' ? '−' : '+'}
                                                </span>
                                                <Money micros={item.amount} tone={item.kind === 'in' || item.kind === 'topup' ? 'green' : 'ink'} />
                                            </span>
                                            {item.status === 'verified' ? <span className="rounded-tag bg-green-tag px-8 py-[3px] text-[11px] font-[600] tracking-[.4px] text-green-text">Verified</span> : null}
                                            {item.status === 'no_receipt' ? <span className="rounded-tag px-8 py-[3px] text-[11px] font-[600] tracking-[.4px] text-muted shadow-[inset_0_0_0_1px_#666]">No receipt</span> : null}
                                        </div>
                                    </>
                                );
                                return item.digest ? (
                                    <Link key={index} className={recentRow} href={`/app/receipts/${item.digest}`}>{row}</Link>
                                ) : (
                                    <button key={index} className={recentRow} onClick={() => setToast('This transfer has no merchant receipt.')} type="button">{row}</button>
                                );
                            })}
                        </div>
                    ) : (
                        <EmptyState
                            action={<Link className={`${primary} bg-red text-white hover:bg-red-hover`} href="/app/pay">Pay someone</Link>}
                            compact
                            hint="Your first transfer shows up here with its receipt."
                            reason="no-rows"
                            title="No activity yet"
                        />
                    )}
                </div>
            </div>
            <AccountSwitcher
                currentAddress={accountAddress}
                onClose={() => setAccountsOpen(false)}
                onSwitched={() => setToast('Account switched.')}
                open={accountsOpen}
            />
        </Screen>
    );
}
