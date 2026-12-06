'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { payeeHref, toPayeeTarget } from '@/components/pay/payees';
import { Screen } from '@/components/Screen';
import { Toast } from '@/components/Overlay';
import { useAuthGuard } from '@/hooks/useAuth';
import { useActivity, useBills, useCreateDecision, useFindings, usePayees, usePayBill, useRunAnalyzer, useSession, useStatement } from '@/hooks/queries';
import { DEMO_MONTH, DEMO_NOW, formatAmount, relativeDays } from '@/lib/format';
import type { ActivityItem, Bill, Receipt, Session, Statement } from '@/lib/types';

const MONTH = DEMO_MONTH;

type Check = { k: string; v: string };

type Card =
    | { kind: 'evidence'; billId: string }
    | { kind: 'list' }
    | { kind: 'instruction' }
    | { kind: 'approval'; billId: string; checks: Check[] }
    | { kind: 'refuse'; billId: string };

type Message = {
    id: number;
    from: 'me' | 'agent';
    text?: string;
    card?: Card;
};

type Reply = Omit<Message, 'id'>;

type ApprovalState = {
    ap: 'ask' | 'run' | 'done' | 'no';
    step: number;
    receipt?: Receipt;
    error?: string;
};

type ChatData = {
    bills: Bill[];
    session: Session | null;
    statement: Statement | null;
    activity: ActivityItem[];
};

const CHIP_STATIC = ['What did I spend on subscriptions?', 'Remind me in 3 days if I spend more than I earn'];

const three = (value: number) => (value / 1_000_000).toFixed(3);

const two = (value: number) => (value / 1_000_000).toFixed(2);

const shortHash = (value: string) => (value.length > 10 ? `${value.slice(0, 6)}…${value.slice(-4)}` : value);

const shortDate = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const unusedDays = (bill: Bill) =>
    bill.lastUsedAt ? Math.max(0, Math.round((DEMO_NOW.getTime() - new Date(bill.lastUsedAt).getTime()) / 86_400_000)) : 0;

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

const chargesFor = (bill: Bill, activity: ActivityItem[]): ActivityItem[] =>
    activity
        .filter((item) => {
            if (item.kind !== 'out') {
                return false;
            }
            const billName = normalize(bill.name);
            const counterparty = normalize(item.counterparty);
            return billName.length > 2 && counterparty.length > 2 && (billName.includes(counterparty) || counterparty.includes(billName));
        })
        .sort((left, right) => new Date(right.time).getTime() - new Date(left.time).getTime());

const latestDay = (activity: ActivityItem[]): string => {
    const times = activity.map((item) => new Date(item.time).getTime());
    return times.length > 0 ? new Date(Math.max(...times)).toISOString().slice(0, 10) : '';
};

const cardStyle = { width: '100%', boxSizing: 'border-box' as const, background: '#303030', borderRadius: 8, padding: '14px 16px' };

const actionRow = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 12 };

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
    <div className="kv">
        <span style={{ color: '#969696' }}>{label}</span>
        <span>{children}</span>
    </div>
);

const EvidenceCard = ({
    bill,
    charge,
    stopped,
    kept,
    busy,
    error,
    onStop,
    onKeep,
}: {
    bill: Bill;
    charge: ActivityItem | null;
    stopped: boolean;
    kept: boolean;
    busy: boolean;
    error: string;
    onStop: () => void;
    onKeep: () => void;
}) => {
    const days = relativeDays(bill.nextDue);
    const result = stopped
        ? { text: `Stopped. Decision recorded, no transaction sent. ${bill.name} will not renew.`, color: '#5fd28f' }
        : kept
          ? { text: 'Kept. I will ask again next month.', color: '#c8c8c8' }
          : null;

    return (
        <div style={{ ...cardStyle, boxShadow: 'inset 3px 0 0 #da291c' }}>
            <div className="ey" style={{ color: '#ff6b5e' }}>{bill.name} · renews in {days} {days === 1 ? 'day' : 'days'}</div>
            <div style={{ marginTop: 8 }}>
                <Field label="Last opened">{bill.lastUsedAt ? shortDate(bill.lastUsedAt) : 'No usage record'}</Field>
                <div className="kv">
                    <span style={{ color: '#969696' }}>Evidence</span>
                    <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        {charge ? `Receipt from ${bill.name}` : 'No signed receipt on file'}
                        {charge?.status === 'verified' ? <span className="ok">Verified</span> : null}
                    </span>
                </div>
                <Field label="Next charge">{three(bill.amount)} on {shortDate(bill.nextDue)}</Field>
            </div>
            {result ? (
                <div className="pop" style={{ marginTop: 12, fontSize: 13, lineHeight: 1.45, color: result.color }}>{result.text}</div>
            ) : (
                <>
                    <div style={actionRow}>
                        <button className="b bw" disabled={busy} onClick={onStop} type="button">Stop it</button>
                        <button className="b bg" disabled={busy} onClick={onKeep} type="button">Keep</button>
                    </div>
                    {error ? <div style={{ marginTop: 10, fontSize: 13, lineHeight: 1.45, color: '#ff6b5e' }}>{error}</div> : null}
                </>
            )}
        </div>
    );
};

const ListCard = ({ rows, count }: { rows: { name: string; who: string; amount: number }[]; count: number }) => {
    const total = rows.reduce((sum, row) => sum + row.amount, 0);
    return (
        <div style={cardStyle}>
            <div className="ey">Subscriptions this month · {count} receipts</div>
            <div style={{ marginTop: 8 }}>
                {rows.map((row) => (
                    <div key={`${row.name}-${row.who}`} className="kv">
                        <span>
                            {row.name} <span style={{ color: '#969696' }}>· {row.who}</span>
                        </span>
                        <span>{three(row.amount)}</span>
                    </div>
                ))}
                <div className="kv" style={{ fontWeight: 600 }}>
                    <span>Total</span>
                    <span>{three(total)}</span>
                </div>
            </div>
        </div>
    );
};

const InstructionCard = ({ result, onSave, onCancel }: { result: 'saved' | 'cancelled' | undefined; onSave: () => void; onCancel: () => void }) => (
    <div style={cardStyle}>
        <div className="ey">Standing instruction</div>
        <div style={{ fontSize: 15, lineHeight: 1.5, marginTop: 6 }}>
            {'"If I spend more than I earn, remind me in 3 days which subscriptions to stop."'}
        </div>
        <div className="kv" style={{ marginTop: 6 }}>
            <span style={{ color: '#969696' }}>Can it stop or pay?</span>
            <span>No, it only asks</span>
        </div>
        {result ? (
            <div className="pop" style={{ marginTop: 12, fontSize: 13, color: result === 'saved' ? '#5fd28f' : '#969696' }}>
                {result === 'saved' ? 'Saved for this chat only. I will only ask, never act on my own.' : 'Not saved.'}
            </div>
        ) : (
            <div style={actionRow}>
                <button className="b bp" onClick={onSave} type="button">Save</button>
                <button className="b bg" onClick={onCancel} type="button">Cancel</button>
            </div>
        )}
    </div>
);

const ApprovalCard = ({
    bill,
    checks,
    steps,
    state,
    sessionKey,
    onApprove,
    onDecline,
}: {
    bill: Bill;
    checks: Check[];
    steps: string[];
    state: ApprovalState;
    sessionKey: string;
    onApprove: () => void;
    onDecline: () => void;
}) => (
    <div style={cardStyle}>
        <div className="row">
            <div>
                <div className="ey">Pay with agent access</div>
                <div style={{ fontWeight: 600, fontSize: 18, marginTop: 4 }}>{bill.name}</div>
                <div style={{ fontSize: 13, color: '#969696' }}>Due {shortDate(bill.nextDue)}</div>
            </div>
            <div style={{ fontWeight: 300, fontSize: 30 }}>{three(bill.amount)}</div>
        </div>
        <div style={{ marginTop: 8 }}>
            {checks.map((check) => (
                <div key={check.k} className="kv">
                    <span style={{ color: '#969696' }}>{check.k}</span>
                    <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        {check.v} <span style={{ color: '#5fd28f' }}>✓</span>
                    </span>
                </div>
            ))}
        </div>
        {state.ap === 'ask' ? (
            <>
                <div style={actionRow}>
                    <button className="b bp" onClick={onApprove} type="button">Approve and pay</button>
                    <button className="b bg" onClick={onDecline} type="button">Not now</button>
                </div>
                {state.error ? <div style={{ marginTop: 10, fontSize: 13, lineHeight: 1.45, color: '#ff6b5e' }}>{state.error}</div> : null}
            </>
        ) : null}
        {state.ap === 'run' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12, fontSize: 14 }}>
                {steps.map((label, index) => (
                    <div className="row" key={label} style={{ justifyContent: 'flex-start' }}>
                        {state.step > index ? (
                            <span className="pop" style={{ width: 18, height: 18, borderRadius: 9999, background: '#03904a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11 }}>✓</span>
                        ) : null}
                        {state.step === index ? (
                            <span className="spin" style={{ width: 14, height: 14, margin: 2, borderRadius: 9999, border: '2px solid #666', borderTopColor: '#da291c' }} />
                        ) : null}
                        {state.step < index ? (
                            <span style={{ width: 14, height: 14, margin: 2, borderRadius: 9999, border: '2px solid #181818' }} />
                        ) : null}
                        <span style={{ color: state.step >= index ? '#fff' : '#666' }}>{label}</span>
                    </div>
                ))}
            </div>
        ) : null}
        {state.ap === 'done' && state.receipt ? (
            <div className="pop" style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, fontWeight: 600 }}>
                    <span style={{ width: 18, height: 18, borderRadius: 9999, background: '#03904a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11 }}>✓</span>
                    Paid {three(state.receipt.amount)} · receipt {state.receipt.status === 'verified' ? 'verified' : state.receipt.status}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '2px 10px', fontSize: 12, color: '#969696' }}>
                    <span>Receipt</span>
                    <span className="mono" style={{ color: '#fff' }} title={state.receipt.digest}>{shortHash(state.receipt.digest)}</span>
                    <span>Tx</span>
                    <span className="mono" style={{ color: '#fff' }} title={state.receipt.txHash}>{shortHash(state.receipt.txHash)}</span>
                    <span>Signed by</span>
                    <span className="mono" style={{ color: '#fff' }}>session {shortHash(sessionKey)}</span>
                </div>
            </div>
        ) : null}
        {state.ap === 'no' ? (
            <div className="pop" style={{ marginTop: 12, fontSize: 13, color: '#969696' }}>Not paid. No decision was recorded.</div>
        ) : null}
    </div>
);

const RefuseCard = ({
    bill,
    cap,
    onPayMyself,
    onChangeLimits,
}: {
    bill: Bill;
    cap: number;
    onPayMyself: () => void;
    onChangeLimits: () => void;
}) => (
    <div style={{ ...cardStyle, boxShadow: 'inset 0 0 0 1px #666' }}>
        <div className="ey">Outside your limits</div>
        <div style={{ marginTop: 8 }}>
            <Field label={`${bill.name} asks for`}><span style={{ color: '#ff6b5e' }}>{three(bill.amount)}</span></Field>
            <Field label="Agent per-payment limit">{two(cap)}</Field>
        </div>
        <div style={actionRow}>
            <button className="b bg" onClick={onPayMyself} type="button">Pay it myself</button>
            <button className="b bg" onClick={onChangeLimits} type="button">Change limits</button>
        </div>
    </div>
);

const Typing = () => (
    <div className="msg typing" style={{ alignSelf: 'flex-start', background: '#303030', borderRadius: 8, padding: '12px 14px', display: 'flex', gap: 4 }}>
        <span />
        <span />
        <span />
    </div>
);

const findBillFor = (bills: Bill[], text: string): Bill | null => {
    const value = normalize(text);
    return bills.find((bill) => {
        const name = normalize(bill.name);
        return name.length > 2 && value.includes(name);
    }) ?? null;
};

const approvalChecks = (bill: Bill, data: ChatData): Check[] => {
    const session = data.session;
    const perPayment = session?.perPaymentCap ?? 0;
    const daily = session?.dailyCap ?? 0;
    const total = session?.totalCap ?? 0;
    const spent = session?.spentTotal ?? 0;
    const today = latestDay(data.activity);
    const todaySpent = data.activity
        .filter((item) => item.kind === 'out' && today !== '' && new Date(item.time).toISOString().slice(0, 10) === today)
        .reduce((sum, item) => sum + item.amount, 0);
    return [
        { k: 'Per payment', v: `${three(bill.amount)} of ${two(perPayment)}` },
        { k: 'Today', v: `${three(todaySpent)} of ${two(daily)}` },
        { k: 'Total after this', v: `${three(spent + bill.amount)} of ${two(total)}` },
        { k: 'Payout', v: `Pinned when you allowed ${bill.name}` },
    ];
};

const answer = (text: string, data: ChatData): Reply[] => {
    const value = text.toLowerCase();
    const active = data.bills.filter((bill) => bill.status !== 'stopped');
    const perPayment = data.session?.perPaymentCap ?? 0;
    const revoked = data.session ? !data.session.active : false;

    if (/remind|instruction|overspend|earn/.test(value)) {
        return [
            { from: 'agent', text: 'Got it. I will save this as a standing instruction:' },
            { from: 'agent', card: { kind: 'instruction' } },
        ];
    }

    if (/\bpay\b/.test(value)) {
        const target = findBillFor(data.bills, value) ?? active[0] ?? null;
        if (!target) {
            return [{ from: 'agent', text: 'I could not match that to a bill in your account. Open Bills to see what I can pay.' }];
        }
        if (target.status === 'stopped') {
            return [{ from: 'agent', text: `${target.name} is stopped, so there is nothing to pay. Turn autopay back on in Bills if you want it again.` }];
        }
        if (revoked) {
            return [
                {
                    from: 'agent',
                    text: `You revoked my payment access on Aevum, so I cannot pay ${target.name}. You can pay it yourself from Home. I can still remind you and answer questions.`,
                },
            ];
        }
        if (perPayment > 0 && target.amount > perPayment) {
            return [
                { from: 'agent', text: `I cannot. ${three(target.amount)} is above your ${two(perPayment)} per-payment limit, and the router on Aevum would reject it.` },
                { from: 'agent', card: { kind: 'refuse', billId: target.id } },
            ];
        }
        return [
            {
                from: 'agent',
                text: `${target.name} is due in ${relativeDays(target.nextDue)} days. Paying now stays inside your agent limits:`,
            },
            { from: 'agent', card: { kind: 'approval', billId: target.id, checks: approvalChecks(target, data) } },
        ];
    }

    const flagged = findBillFor(active, value);

    if (/subscri|spend|spent|list/.test(value)) {
        const rows = active
            .map((bill) => {
                const charges = chargesFor(bill, data.activity);
                return { name: bill.name, who: bill.autopay ? 'agent' : 'you', amount: charges[0]?.amount ?? bill.amount };
            })
            .filter((row) => row.amount > 0);
        const count = data.activity.filter((item) => item.kind === 'out' && item.status === 'verified').length;
        const out = data.statement?.out ?? 0;
        const biggest = rows.slice().sort((left, right) => right.amount - left.amount)[0];
        return [
            { from: 'agent', text: `You paid ${three(out)} out this month, across ${count} signed receipts.` },
            { from: 'agent', card: { kind: 'list' } },
            ...(biggest
                ? [{ from: 'agent' as const, text: `${biggest.name} is the biggest at ${three(biggest.amount)}. ${data.bills.find((bill) => bill.name === biggest.name)?.autopay ? 'Autopay is on, so I pay it without asking.' : 'Autopay is off, so I ask you first.'}` }]
                : []),
        ];
    }

    if (/why|flag|stop|evidence/.test(value)) {
        const target = flagged ?? active.filter((bill) => bill.lastUsedAt).sort((left, right) => unusedDays(right) - unusedDays(left))[0] ?? active[0] ?? null;
        if (!target) {
            return [{ from: 'agent', text: 'Nothing in your bills needs a decision right now.' }];
        }
        const charges = chargesFor(target, data.activity);
        const opened = target.lastUsedAt ? `Your last sign-in was ${shortDate(target.lastUsedAt)}.` : 'There is no usage record for it.';
        return [
            {
                from: 'agent',
                text: `${target.name} ${charges[0] ? 'has a signed receipt on file' : 'has no receipt on file'}: ${opened} It renews in ${relativeDays(target.nextDue)} days.`,
            },
            { from: 'agent', card: { kind: 'evidence', billId: target.id } },
        ];
    }

    return [
        {
            from: 'agent',
            text: 'I read your receipts and bills, answer questions about your money, pay bills inside your limits after you approve, and set reminders. I never stop or pay anything without asking you first.',
        },
    ];
};

export default function AgentChat() {
    const ready = useAuthGuard();
    const router = useRouter();
    const session = useSession();
    const bills = useBills();
    const statement = useStatement(MONTH);
    const findings = useFindings(MONTH);
    const activity = useActivity(100);
    const payees = usePayees();
    const decision = useCreateDecision();
    const payBillMutation = usePayBill();
    const analyze = useRunAnalyzer();
    const [messages, setMessages] = useState<Message[]>([]);
    const [typing, setTyping] = useState(false);
    const [draft, setDraft] = useState('');
    const [decisionState, setDecisionState] = useState<Record<string, 'stopped' | 'kept'>>({});
    const [urgentError, setUrgentError] = useState('');
    const [instructions, setInstructions] = useState<Record<number, 'saved' | 'cancelled'>>({});
    const [approvals, setApprovals] = useState<Record<number, ApprovalState>>({});
    const [toast, setToast] = useState('');
    const sequence = useRef(0);
    const timers = useRef<number[]>([]);
    const scroller = useRef<HTMLDivElement>(null);

    const billList = useMemo(() => bills.data?.bills ?? [], [bills.data]);
    const payeeList = useMemo(() => (payees.data ?? []).map(toPayeeTarget), [payees.data]);
    const activeBills = useMemo(() => billList.filter((bill) => bill.status !== 'stopped'), [billList]);
    const flaggedFinding = findings.data?.find((item) => item.kind === 'unused_subscription');
    const flaggedBill = useMemo(() => {
        const fromFinding = flaggedFinding
            ? activeBills.find((bill) => flaggedFinding.question.toLowerCase().includes(bill.name.toLowerCase()))
            : undefined;
        return fromFinding
            ?? activeBills.filter((bill) => bill.lastUsedAt && unusedDays(bill) >= 14).sort((left, right) => unusedDays(right) - unusedDays(left))[0]
            ?? null;
    }, [activeBills, flaggedFinding]);
    const dueBill = useMemo(
        () => activeBills.slice().sort((left, right) => relativeDays(left.nextDue) - relativeDays(right.nextDue))[0] ?? null,
        [activeBills],
    );

    useEffect(() => {
        if (!toast) {
            return;
        }
        const timer = window.setTimeout(() => setToast(''), 2600);
        return () => window.clearTimeout(timer);
    }, [toast]);

    useEffect(() => {
        const node = scroller.current;
        if (node) {
            node.scrollTop = node.scrollHeight;
        }
    }, [messages, typing, approvals, instructions, decisionState]);

    useEffect(() => {
        const list = timers.current;
        return () => list.forEach((timer) => window.clearTimeout(timer));
    }, []);

    if (!ready) {
        return null;
    }

    const revoked = session.data ? !session.data.active : false;
    const total = session.data?.totalCap ?? 0;
    const spent = session.data?.spentTotal ?? 0;
    const remaining = Math.max(0, total - spent);
    const expiry = session.data
        ? new Date(session.data.expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
        : '—';
    const status = revoked ? 'Advise only · cannot pay' : session.data ? `Watching · can pay ${three(remaining)} more until ${expiry}` : 'Reading your session…';
    const sessionKey = session.data?.sessionKey ?? '';

    const greeting = statement.data
        ? `This month you spent ${formatAmount(Math.abs(statement.data.net))} ${statement.data.net < 0 ? 'more' : 'less'} than you earned.${flaggedBill ? ' One thing needs you now:' : ''}`
        : 'Reading your receipts…';
    const script: Message[] = [
        { id: -1, from: 'agent', text: greeting },
        ...(flaggedBill ? [{ id: -2, from: 'agent' as const, card: { kind: 'evidence' as const, billId: flaggedBill.id } }] : []),
    ];

    const chips = [
        CHIP_STATIC[0],
        CHIP_STATIC[1],
        ...(dueBill ? [`Pay ${dueBill.name} now`] : []),
        ...(flaggedBill ? [`Why is ${flaggedBill.name} flagged?`] : []),
    ];

    const ask = async (raw: string) => {
        const clean = raw.trim();
        if (!clean || typing) {
            return;
        }
        sequence.current += 1;
        setMessages((current) => [...current, { id: sequence.current, from: 'me', text: clean }]);
        setDraft('');
        setTyping(true);
        try {
            if (/why|flag|stop|evidence/.test(clean.toLowerCase())) {
                await analyze.mutateAsync(MONTH).catch(() => undefined);
            }
            const [freshBills, freshSession, freshStatement, freshActivity] = await Promise.all([
                bills.refetch(),
                session.refetch(),
                statement.refetch(),
                activity.refetch(),
            ]);
            const data: ChatData = {
                bills: freshBills.data?.bills ?? billList,
                session: freshSession.data ?? null,
                statement: freshStatement.data ?? null,
                activity: freshActivity.data ?? [],
            };
            const replies = answer(clean, data);
            timers.current.push(
                window.setTimeout(() => {
                    setTyping(false);
                    setMessages((current) => [
                        ...current,
                        ...replies.map((reply) => {
                            sequence.current += 1;
                            return { ...reply, id: sequence.current };
                        }),
                    ]);
                }, 500),
            );
        } catch (reason) {
            setTyping(false);
            const message = reason instanceof Error ? reason.message : 'I could not read your account just now.';
            sequence.current += 1;
            setMessages((current) => [...current, { id: sequence.current, from: 'agent', text: message }]);
        }
    };

    const record = async (billId: string, action: 'stop' | 'keep', name: string) => {
        setUrgentError('');
        try {
            await decision.mutateAsync({ billId, action });
            setDecisionState((current) => ({ ...current, [billId]: action === 'stop' ? 'stopped' : 'kept' }));
            setToast(action === 'stop' ? `${name} stopped.` : 'Kept. I will ask again next month.');
        } catch (error) {
            setUrgentError(error instanceof Error ? error.message : 'Could not record the decision. Try again.');
        }
    };

    const approve = async (id: number, bill: Bill) => {
        if (approvals[id]?.ap === 'run') {
            return;
        }
        const startedAt = Date.now();
        setApprovals((current) => ({ ...current, [id]: { ap: 'run', step: 0 } }));
        [700, 1400, 2100, 2800].forEach((delay, index) => {
            timers.current.push(
                window.setTimeout(() => {
                    setApprovals((current) => {
                        const state = current[id];
                        if (!state || state.ap !== 'run') {
                            return current;
                        }
                        return { ...current, [id]: { ...state, step: index + 1 } };
                    });
                }, delay),
            );
        });
        try {
            const receipt = await payBillMutation.mutateAsync(bill.id);
            const wait = Math.max(0, 3100 - (Date.now() - startedAt));
            timers.current.push(
                window.setTimeout(() => {
                    setApprovals((current) => ({ ...current, [id]: { ap: 'done', step: 4, receipt } }));
                    setToast(`${bill.name} paid by your agent`);
                }, wait),
            );
        } catch (error) {
            const wait = Math.max(0, 3100 - (Date.now() - startedAt));
            timers.current.push(
                window.setTimeout(() => {
                    setApprovals((current) => ({
                        ...current,
                        [id]: { ap: 'ask', step: 0, error: error instanceof Error ? error.message : 'Payment failed.' },
                    }));
                    setToast(`${bill.name} was not paid`);
                }, wait),
            );
        }
    };

    const renderCard = (message: Message) => {
        const card = message.card;
        if (!card) {
            return null;
        }
        if (card.kind === 'instruction') {
            return (
                <InstructionCard
                    onCancel={() => setInstructions((current) => ({ ...current, [message.id]: 'cancelled' }))}
                    onSave={() => {
                        setInstructions((current) => ({ ...current, [message.id]: 'saved' }));
                        setToast('Instruction saved for this chat');
                    }}
                    result={instructions[message.id]}
                />
            );
        }
        if (card.kind === 'list') {
            const rows = activeBills
                .map((bill) => {
                    const charges = chargesFor(bill, activity.data ?? []);
                    return { name: bill.name, who: bill.autopay ? 'agent' : 'you', amount: charges[0]?.amount ?? bill.amount };
                })
                .filter((row) => row.amount > 0);
            const count = (activity.data ?? []).filter((item) => item.kind === 'out' && item.status === 'verified').length;
            return <ListCard count={count} rows={rows} />;
        }
        const bill = activeBills.find((item) => item.id === card.billId) ?? billList.find((item) => item.id === card.billId) ?? null;
        if (!bill) {
            return null;
        }
        if (card.kind === 'evidence') {
            return (
                <EvidenceCard
                    bill={bill}
                    busy={decision.isPending}
                    charge={chargesFor(bill, activity.data ?? [])[0] ?? null}
                    error={urgentError}
                    kept={decisionState[bill.id] === 'kept'}
                    onKeep={() => record(bill.id, 'keep', bill.name)}
                    onStop={() => record(bill.id, 'stop', bill.name)}
                    stopped={decisionState[bill.id] === 'stopped'}
                />
            );
        }
        if (card.kind === 'approval') {
            return (
                <ApprovalCard
                    bill={bill}
                    checks={card.checks}
                    onApprove={() => approve(message.id, bill)}
                    onDecline={() => setApprovals((current) => ({ ...current, [message.id]: { ap: 'no', step: 0 } }))}
                    sessionKey={sessionKey}
                    state={approvals[message.id] ?? { ap: 'ask', step: 0 }}
                    steps={['Your decision recorded', 'Session key signs the payment', 'Router checks your limits', `${bill.name} signs the receipt`]}
                />
            );
        }
        return (
            <RefuseCard
                bill={bill}
                cap={session.data?.perPaymentCap ?? 0}
                onChangeLimits={() => setToast('New limits need your signature on a new grant')}
                onPayMyself={() => {
                    const payee = payeeList.find((item) => item.name.toLowerCase() === bill.name.toLowerCase());
                    if (payee) {
                        router.push(payeeHref(payee));
                        return;
                    }
                    setToast(`No registered payee for ${bill.name}`);
                }}
            />
        );
    };

    return (
        <Screen nav={false}>
            <Toast message={toast} />
            <div className="flex h-full flex-col" style={{ background: '#181818' }}>
                <header
                    className="flex shrink-0 items-center gap-12 border-b border-hairline"
                    style={{ height: 64, padding: '12px 22px 0', boxSizing: 'content-box' }}
                >
                    <Link aria-label="Back" className="b bg" href="/app/agent" style={{ minHeight: 36, width: 36, padding: 0 }}>
                        ←
                    </Link>
                    <div className="min-w-0 flex-1">
                        <div style={{ fontWeight: 600, fontSize: 16 }}>Philae agent</div>
                        <div style={{ fontSize: 12, color: revoked ? '#969696' : '#ff6b5e' }}>● {status}</div>
                    </div>
                </header>

                <div
                    ref={scroller}
                    style={{ flex: 1, overflowY: 'auto', padding: '16px 22px 12px', display: 'flex', flexDirection: 'column', gap: 10 }}
                >
                    <div className="small" style={{ alignSelf: 'center', fontSize: 12, color: '#666', padding: '4px 0 6px' }}>
                        Reads your receipts · pays only inside your limits · asks before acting
                    </div>

                    {[...script, ...messages].map((message) => {
                        const me = message.from === 'me';
                        return (
                            <div
                                key={message.id}
                                className="msg"
                                style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: me ? 'flex-end' : 'flex-start' }}
                            >
                                {message.text ? (
                                    <div
                                        style={{
                                            maxWidth: '84%',
                                            padding: '10px 14px',
                                            borderRadius: 8,
                                            fontSize: 15,
                                            lineHeight: 1.45,
                                            background: me ? '#fff' : '#303030',
                                            color: me ? '#181818' : '#fff',
                                        }}
                                    >
                                        {message.text}
                                    </div>
                                ) : null}
                                {renderCard(message)}
                            </div>
                        );
                    })}

                    {typing ? <Typing /> : null}
                </div>

                <div
                    style={{
                        flexShrink: 0,
                        borderTop: '1px solid #303030',
                        padding: '10px 0 24px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                        background: '#181818',
                    }}
                >
                    <div className="chips">
                        {chips.map((chip) => (
                            <button className="chipq" key={chip} onClick={() => ask(chip)} type="button">
                                {chip}
                            </button>
                        ))}
                    </div>
                    <div style={{ display: 'flex', gap: 8, padding: '0 22px' }}>
                        <input
                            aria-label="Message"
                            className="in"
                            onChange={(event) => setDraft(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                    void ask(draft);
                                }
                            }}
                            placeholder="Ask or tell your agent…"
                            style={{ flex: 1 }}
                            value={draft}
                        />
                        <button
                            aria-label="Send"
                            className="b bp"
                            onClick={() => void ask(draft)}
                            style={{ width: 48, padding: 0, opacity: draft.trim() ? 1 : 0.4 }}
                            type="button"
                        >
                            <svg aria-hidden="true" fill="none" height="18" stroke="#fff" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" width="18">
                                <path d="M5 12h14M13 6l6 6-6 6" />
                            </svg>
                        </button>
                    </div>
                </div>
            </div>
        </Screen>
    );
}
