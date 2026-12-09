'use client';

import Link from 'next/link';
import { Screen } from '@/components/Screen';
import { EmptyState } from '@/components/state/EmptyState';
import { ErrorState } from '@/components/state/ErrorState';
import { Money, MoneyFigure } from '@/components/state/money';
import { PageSkeleton } from '@/components/state/PageSkeleton';
import { StaleBanner } from '@/components/state/StaleBanner';
import { useAuthGuard } from '@/hooks/useAuth';
import { useBills, useStatement } from '@/hooks/queries';
import { usePageState } from '@/hooks/usePageState';
import { currentMonth, formatSignedToken, monthLabel } from '@/lib/format';

const MONTH = currentMonth();

const BAR_COLORS = ['#da291c', '#fff', '#969696', '#303030'];

const Head = ({ month }: { month: string }) => (
    <div className="flex items-center justify-between gap-12">
        <span className="font-[600] text-[18px]">Statement</span>
        <span className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">{month}</span>
    </div>
);

export default function Statement() {
    const ready = useAuthGuard();
    const statement = useStatement(MONTH);
    const bills = useBills();
    const state = usePageState(statement, { isEmpty: (data) => data.categories.length === 0 });

    if (!ready || state.kind === 'loading') {
        return <PageSkeleton variant="statement" />;
    }

    if (state.kind === 'error') {
        return (
            <Screen>
                <div className="px-22 pt-24">
                    <Head month="—" />
                </div>
                <ErrorState message={state.message} onRetry={state.retry} />
            </Screen>
        );
    }

    if (state.kind === 'empty') {
        return (
            <Screen>
                <div className="flex flex-col gap-16 px-22 pt-24 leading-[1.17]">
                    <Head month={monthLabel(MONTH)} />
                    <EmptyState
                        action={<Link className="b bp" href="/app/pay">Pay someone</Link>}
                        hint="A transfer puts its category, amount and receipt here."
                        reason={state.reason}
                        title="No transfers yet"
                    />
                </div>
            </Screen>
        );
    }

    const data = state.data;
    const categories = data.categories;
    const total = categories.reduce((sum, category) => sum + category.amount, 0);
    const largest = categories.reduce((max, category) => Math.max(max, category.amount), 0);
    const agentPayments = (bills.data?.bills ?? []).filter((bill) => bill.autopay && bill.status !== 'stopped').length;

    return (
        <Screen>
            {state.stale ? <StaleBanner onRetry={state.retry} /> : null}
            <div className="flex flex-col gap-16 px-22 pt-24 leading-[1.17]">
                <Head month={monthLabel(data.month)} />

                <div className="stg flex flex-col gap-16">
                    <h1 className="font-[300] text-[30px] leading-[36px] tracking-[-.3px] text-ink">{data.headline}</h1>

                    <div className="grid grid-cols-3 gap-8">
                        <div className="rounded-card bg-surface p-12">
                            <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">In</div>
                            <div className="font-[300] text-[18px] leading-[26px]"><Money micros={data.in} /></div>
                        </div>
                        <div className="rounded-card bg-surface p-12">
                            <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Out</div>
                            <div className="font-[300] text-[18px] leading-[26px]"><Money micros={data.out} /></div>
                        </div>
                        <div className="rounded-card bg-red p-12">
                            <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-white">Net</div>
                            <div className="font-[300] text-[18px] leading-[26px] text-white">{formatSignedToken(data.net)}</div>
                        </div>
                    </div>

                    <div className="flex gap-[3px]">
                        {categories.map((category, index) => (
                            <span
                                key={category.name}
                                className="bar h-[6px] rounded-pill"
                                style={{
                                    width: `${total > 0 ? Math.round((category.amount / total) * 100) : 0}%`,
                                    background: BAR_COLORS[index % BAR_COLORS.length],
                                    animationDelay: `${index * 0.1}s`,
                                }}
                            />
                        ))}
                    </div>

                    <div>
                        {categories.map((category, index) => (
                            <div
                                key={category.name}
                                className={`flex items-center justify-between gap-12 py-14 text-[16px] leading-[18px] ${index === categories.length - 1 ? '' : 'border-b border-hairline'}`}
                            >
                                <span>{category.name}, {category.count}</span>
                                <Money micros={category.amount} />
                            </div>
                        ))}
                    </div>

                    <div className="flex flex-col gap-8 rounded-card bg-surface p-16">
                        <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Who paid</div>
                        <div className="flex items-center justify-between gap-12 text-[16px] leading-[18px]">
                            <span>You</span>
                            <Money micros={data.paidBy.you} />
                        </div>
                        <div className="flex items-center justify-between gap-12 text-[16px] leading-[18px]">
                            <span>Philae agent, {agentPayments} payments</span>
                            <Money micros={data.paidBy.agent} />
                        </div>
                    </div>

                    <div className="flex items-center justify-between gap-12 rounded-card bg-surface px-16 py-12">
                        <span className="text-[13px] text-muted">Largest category</span>
                        <MoneyFigure micros={largest} size={20} tickerSize={12} />
                    </div>
                </div>
            </div>
        </Screen>
    );
}
