'use client';

import { Screen } from '@/components/Screen';
import { useAuthGuard } from '@/hooks/useAuth';
import { useBills, useStatement } from '@/hooks/queries';
import { currentMonth, formatAmount, formatSignedAmount, monthLabel } from '@/lib/format';

const MONTH = currentMonth();

const BAR_COLORS = ['#da291c', '#fff', '#969696', '#303030'];

export default function Statement() {
    const ready = useAuthGuard();
    const statement = useStatement(MONTH);
    const bills = useBills();

    if (!ready) {
        return null;
    }

    const data = statement.data;
    const categories = data?.categories ?? [];
    const total = categories.reduce((sum, category) => sum + category.amount, 0);
    const headline = data?.headline ?? '—';
    const agentPayments = (bills.data?.bills ?? []).filter((bill) => bill.autopay && bill.status !== 'stopped').length;

    return (
        <Screen>
            <div className="flex flex-col gap-16 px-22 pt-24 leading-[1.17]">
                <div className="flex items-center justify-between gap-12">
                    <span className="font-[600] text-[18px]">Statement</span>
                    <span className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">{data ? monthLabel(data.month) : '—'}</span>
                </div>

                <div className="stg flex flex-col gap-16">
                    <h1 className="font-[300] text-[30px] leading-[36px] tracking-[-.3px] text-ink">{headline}</h1>

                    <div className="grid grid-cols-3 gap-8">
                        <div className="rounded-card bg-surface p-12">
                            <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">In</div>
                            <div className="font-[300] text-[26px] leading-[31px]">{data ? formatAmount(data.in) : '—'}</div>
                        </div>
                        <div className="rounded-card bg-surface p-12">
                            <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Out</div>
                            <div className="font-[300] text-[26px] leading-[31px]">{data ? formatAmount(data.out) : '—'}</div>
                        </div>
                        <div className="rounded-card bg-red p-12">
                            <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-white">Net</div>
                            <div className="font-[300] text-[26px] leading-[31px]">{data ? formatSignedAmount(data.net) : '—'}</div>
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
                                <span>{formatAmount(category.amount)}</span>
                            </div>
                        ))}
                    </div>

                    <div className="flex flex-col gap-8 rounded-card bg-surface p-16">
                        <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Who paid</div>
                        <div className="flex items-center justify-between gap-12 text-[16px] leading-[18px]">
                            <span>You</span>
                            <span>{data ? formatAmount(data.paidBy.you, 3) : '—'}</span>
                        </div>
                        <div className="flex items-center justify-between gap-12 text-[16px] leading-[18px]">
                            <span>Philae agent, {agentPayments} payments</span>
                            <span>{data ? formatAmount(data.paidBy.agent, 3) : '—'}</span>
                        </div>
                    </div>
                </div>
            </div>
        </Screen>
    );
}
