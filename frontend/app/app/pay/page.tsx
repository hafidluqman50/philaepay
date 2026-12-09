'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { ADDRESS_PATTERN, addressHref, filterPayees, payeeHref, toPayeeTarget } from '@/components/pay/payees';
import { Screen } from '@/components/Screen';
import { EmptyState } from '@/components/state/EmptyState';
import { ErrorState } from '@/components/state/ErrorState';
import { PageSkeleton } from '@/components/state/PageSkeleton';
import { StaleBanner } from '@/components/state/StaleBanner';
import { useAuthGuard } from '@/hooks/useAuth';
import { useActivity, usePayees } from '@/hooks/queries';
import { usePageState } from '@/hooks/usePageState';
import { relativeTime, shortAddress } from '@/lib/format';
import type { PayeeTarget } from '@/components/pay/payees';

const ScanIcon = () => (
    <svg aria-hidden="true" fill="none" height="22" stroke="#fff" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="22">
        <path d="M3 7V4a1 1 0 0 1 1-1h3M17 3h3a1 1 0 0 1 1 1v3M21 17v3a1 1 0 0 1-1 1h-3M7 21H4a1 1 0 0 1-1-1v-3M7 7h4v4H7zM13 13h4v4h-4zM13 7h4M7 13v4" />
    </svg>
);

const Chevron = () => (
    <svg aria-hidden="true" fill="none" height="18" stroke="#969696" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" width="18">
        <path d="M9 6l6 6-6 6" />
    </svg>
);

const PayeeRow = ({ payee, note }: { payee: PayeeTarget; note?: string }) => (
    <div className="flex items-center gap-4 border-b border-hairline">
        <Link className="flex min-w-0 flex-1 items-center justify-between gap-12 py-14 text-left" href={payeeHref(payee)}>
            <span className="flex min-w-0 items-center gap-12">
                <span className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-card bg-surface text-[16px] font-[600]">{payee.initial}</span>
                <span className="min-w-0">
                    <span className="block text-[15px] font-[600]">{payee.name}</span>
                    <span className="block text-[13px] text-muted">{note ?? payee.sub}</span>
                </span>
            </span>
            <span className="flex items-center gap-8">
                {payee.receipts ? <span className="ok">Receipts</span> : null}
                <Chevron />
            </span>
        </Link>
    </div>
);

const Head = () => (
    <div className="row">
        <Link className="b bg" href="/app/home" style={{ minHeight: 36, padding: '0 12px' }}>← Back</Link>
        <span className="ey">Pay</span>
    </div>
);

export default function PayHub() {
    const ready = useAuthGuard();
    const router = useRouter();
    const payees = usePayees();
    const activity = useActivity(50);
    const [query, setQuery] = useState('');
    const search = useRef<HTMLInputElement>(null);

    const value = query.trim();
    const targets = (payees.data ?? []).map(toPayeeTarget);
    // A pasted address resolves to a shop when registered, otherwise it is a
    // plain transfer. A wallet has to be able to send anywhere.
    const addressHit = ADDRESS_PATTERN.test(value);
    const addressTarget = addressHit
        ? targets.find((target) => target.to.toLowerCase() === value.toLowerCase()) ?? null
        : null;
    const recent = (() => {
        const seen = new Set<string>();
        const rows: { payee: PayeeTarget; time: string }[] = [];
        for (const item of activity.data ?? []) {
            if (item.kind !== 'out') {
                continue;
            }
            const payee = targets.find((target) => target.merchantId === item.merchantId || (item.to && target.to.toLowerCase() === item.to.toLowerCase()));
            if (!payee || seen.has(payee.key)) {
                continue;
            }
            seen.add(payee.key);
            rows.push({ payee, time: item.time });
        }
        return rows;
    })();
    const matches = addressHit ? [] : filterPayees(recent.map((row) => row.payee), query);
    const noHits = Boolean(value) && matches.length === 0 && !addressHit;
    // The hub is empty when nobody is payable yet: no shops and no past payees.
    // A search with no match is a different fact, rendered as `filtered`.
    const state = usePageState([payees, activity], {
        isEmpty: () => recent.length === 0 && (payees.data ?? []).length === 0,
    });

    if (!ready || state.kind === 'loading') {
        return <PageSkeleton variant="pay" />;
    }

    if (state.kind === 'error') {
        return (
            <Screen nav={false}>
                <div className="flex items-center gap-12 px-22 pt-24">
                    <Link className="b bg" href="/app/home" style={{ minHeight: 36, padding: '0 12px' }}>← Back</Link>
                    <span className="ey">Pay</span>
                </div>
                <ErrorState message={state.message} onRetry={state.retry} />
            </Screen>
        );
    }

    // An address always escapes the empty state: a wallet can pay anyone.
    const escaping = addressHit && Boolean(value);

    return (
        <Screen nav={false}>
            {state.kind === 'ready' && state.stale ? <StaleBanner onRetry={state.retry} /> : null}
            <div className="flex min-h-full flex-col gap-14 px-22 pt-24 pb-32">
                <Head />

                <div className="stg flex flex-col gap-14">
                    <h1 className="h1">Who are you paying?</h1>

                    <div className="flex gap-8">
                        <input
                            aria-label="Search payee"
                            className="in flex-1"
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder="Name or 0x address"
                            ref={search}
                            value={query}
                        />
                        <Link aria-label="Scan QR" className="b bp" href="/app/pay/scan" style={{ padding: 0, width: 48 }}>
                            <ScanIcon />
                        </Link>
                    </div>

                    {addressTarget ? (
                        <button
                            className="li"
                            onClick={() => router.push(payeeHref(addressTarget))}
                            style={{ background: '#303030', border: 0, borderRadius: 8, padding: '14px 16px' }}
                            type="button"
                        >
                            <span>
                                <span className="block font-mono text-[14px]">{addressTarget.name}</span>
                                <span className="mt-2 block text-[13px] text-muted">Registered shop · receipt included</span>
                            </span>
                            <Chevron />
                        </button>
                    ) : null}

                    {escaping && !addressTarget ? (
                        <button
                            className="li"
                            onClick={() => router.push(addressHref(value))}
                            style={{ background: '#303030', border: 0, borderRadius: 8, padding: '14px 16px' }}
                            type="button"
                        >
                            <span>
                                <span className="block font-mono text-[14px]">{shortAddress(value)}</span>
                                <span className="mt-2 block text-[13px] text-muted">Send to this address · no receipt</span>
                            </span>
                            <Chevron />
                        </button>
                    ) : null}

                    {value && !escaping ? (
                        <>
                            <div className="ey">Matches</div>
                            <div>
                                {matches.map((payee) => (
                                    <PayeeRow key={payee.key} payee={payee} />
                                ))}
                                {noHits ? (
                                    <EmptyState
                                        action={<button className="b bg w-full" onClick={() => setQuery('')} type="button">Clear the search</button>}
                                        compact
                                        hint="Names come from shops you have paid. Paste a full 0x address to pay anyone."
                                        reason="filtered"
                                    />
                                ) : null}
                            </div>
                        </>
                    ) : null}

                    {!value && state.kind === 'empty' ? (
                        <EmptyState
                            action={<button className="b bp w-full" onClick={() => search.current?.focus()} type="button">Enter an address</button>}
                            hint="Paste a full 0x address, or scan a merchant QR."
                            reason={state.reason}
                            title="No recent payees"
                        />
                    ) : null}

                    {!value && state.kind === 'ready' ? (
                        <>
                            <div className="ey">Recent</div>
                            <div>
                                {recent.length === 0 ? (
                                    <EmptyState
                                        action={<button className="b bp w-full" onClick={() => search.current?.focus()} type="button">Enter an address</button>}
                                        compact
                                        hint="Paste a full 0x address, or scan a merchant QR."
                                        reason="no-rows"
                                        title="No recent payees"
                                    />
                                ) : (
                                    recent.map((row) => (
                                        <PayeeRow key={row.payee.key} payee={row.payee} note={`Paid ${relativeTime(row.time)}`} />
                                    ))
                                )}
                            </div>
                        </>
                    ) : null}
                </div>
            </div>
        </Screen>
    );
}
