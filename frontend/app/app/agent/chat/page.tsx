'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { payeeHref, toPayeeTarget } from '@/components/pay/payees';
import { Screen } from '@/components/Screen';
import { Toast } from '@/components/Overlay';
import { useAuthGuard } from '@/hooks/useAuth';
import { sendAgentMessageStream } from '@/lib/api';
import { getVaultMeta } from '@/lib/vault';
import { loadThread, newThreadId, saveThread, type ChatThread } from '@/lib/chatStore';
import {
    useAcceptSubscription,
    useActivity,
    useAgentChat,
    useBills,
    useCreateDecision,
    useDetectSubscriptions,
    useFindings,
    usePayBill,
    usePayees,
    useSession,
    useStatement,
} from '@/hooks/queries';
import { ApiError } from '@/lib/api';
import { currentMonth, formatAmount } from '@/lib/format';
import type { AgentCard, Bill, Receipt, SubscriptionCandidate } from '@/lib/types';

const MONTH = currentMonth();

/** The exact sentence the approval card shows when the executor has no key. */
const KEY_MISSING = 'My signing key is not set up, so I cannot pay this yet.';

type Message = ChatThread['messages'][number];

type PayState = {
    ap: 'ask' | 'run' | 'done' | 'no';
    receipt?: Receipt;
    error?: string;
    keyMissing?: boolean;
};

const three = (value: number) => (value / 1_000_000).toFixed(3);

const two = (value: number) => (value / 1_000_000).toFixed(2);

const shortHash = (value: string) => (value.length > 10 ? `${value.slice(0, 6)}…${value.slice(-4)}` : value);

const shortDate = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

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
    evidence,
    stopped,
    kept,
    busy,
    error,
    onStop,
    onKeep,
}: {
    bill: Bill;
    /** Whether a signed receipt for this merchant was found in the owner's rows. */
    evidence: { present: boolean; verified: boolean };
    stopped: boolean;
    kept: boolean;
    busy: boolean;
    error: string;
    onStop: () => void;
    onKeep: () => void;
}) => {
    const days = Math.max(0, Math.ceil((new Date(bill.nextDue).getTime() - Date.now()) / 86_400_000));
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
                        {evidence.present ? `Receipt from ${bill.name}` : 'No signed receipt on file'}
                        {evidence.present && evidence.verified ? <span className="ok">Verified</span> : null}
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

const ListCard = ({ card }: { card: AgentCard }) => {
    const rows = card.rows ?? [];
    return (
        <div style={cardStyle}>
            <div className="ey">Subscriptions this month · {card.count ?? rows.length} receipts</div>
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
                    <span>{three(card.total ?? rows.reduce((sum, row) => sum + row.amount, 0))}</span>
                </div>
            </div>
        </div>
    );
};

/** A merchant the detector found that no bill covers yet. */
const TrackCard = ({
    candidate,
    busy,
    error,
    tracked,
    onTrack,
}: {
    candidate: SubscriptionCandidate;
    busy: boolean;
    error: string;
    tracked: Bill | null;
    onTrack: () => void;
}) => (
    <div style={{ ...cardStyle, boxShadow: 'inset 3px 0 0 #ff6b5e' }}>
        <div className="ey" style={{ color: '#ff6b5e' }}>{candidate.name} · detected, not tracked</div>
        <div style={{ marginTop: 8 }}>
            <Field label="Charges">{candidate.occurrences} verified receipts</Field>
            <Field label="Every">~{candidate.intervalDays} days</Field>
            <Field label="Last">{three(candidate.amount)} on {shortDate(candidate.lastPaidAt)}</Field>
            <Field label="Estimated next">{shortDate(tracked ? tracked.nextDue : candidate.nextDue)}</Field>
        </div>
        {tracked ? (
            <div className="pop" style={{ marginTop: 12, fontSize: 13, lineHeight: 1.45, color: '#5fd28f' }}>
                Tracked. {tracked.name} renews {shortDate(tracked.nextDue)}.
            </div>
        ) : (
            <>
                <button className="b bp" disabled={busy} onClick={onTrack} style={{ marginTop: 12, width: '100%' }} type="button">
                    Track this subscription
                </button>
                {error ? <div style={{ marginTop: 10, fontSize: 13, lineHeight: 1.45, color: '#ff6b5e' }}>{error}</div> : null}
            </>
        )}
    </div>
);

const ApprovalCard = ({
    bill,
    card,
    state,
    sessionKey,
    onApprove,
    onDecline,
}: {
    bill: Bill;
    card: AgentCard;
    state: PayState;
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
            {(card.checks ?? []).map((check) => (
                <div key={check.label} className="kv">
                    <span style={{ color: '#969696' }}>{check.label}</span>
                    <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        {check.value} <span style={{ color: check.passed ? '#5fd28f' : '#ff6b5e' }}>{check.passed ? '✓' : '✕'}</span>
                    </span>
                </div>
            ))}
        </div>
        {state.ap === 'ask' ? (
            <>
                <div style={actionRow}>
                    <button className="b bp" disabled={state.keyMissing} onClick={onApprove} type="button">Approve and pay</button>
                    <button className="b bg" onClick={onDecline} type="button">Not now</button>
                </div>
                {state.error ? <div style={{ marginTop: 10, fontSize: 13, lineHeight: 1.45, color: '#ff6b5e' }}>{state.error}</div> : null}
            </>
        ) : null}
        {state.ap === 'run' ? (
            <div className="row" style={{ justifyContent: 'flex-start', marginTop: 12, fontSize: 14, gap: 10 }}>
                <span className="spin" style={{ width: 14, height: 14, borderRadius: 9999, border: '2px solid #666', borderTopColor: '#da291c' }} />
                <span>Signing with your key and sending the payment</span>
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
    card,
    onPayMyself,
    onChangeLimits,
}: {
    bill: Bill;
    card: AgentCard;
    onPayMyself: () => void;
    onChangeLimits: () => void;
}) => (
    <div style={{ ...cardStyle, boxShadow: 'inset 0 0 0 1px #666' }}>
        <div className="ey">Outside your limits</div>
        <div style={{ marginTop: 8 }}>
            <Field label={`${bill.name} asks for`}><span style={{ color: '#ff6b5e' }}>{three(card.amount ?? bill.amount)}</span></Field>
            <Field label="Agent per-payment limit">{two(card.cap ?? 0)}</Field>
        </div>
        <div style={{ marginTop: 8, fontSize: 13, lineHeight: 1.45, color: '#ff6b5e' }}>{card.reason}</div>
        <div style={actionRow}>
            <button className="b bg" onClick={onPayMyself} type="button">Pay it myself</button>
            <button className="b bg" onClick={onChangeLimits} type="button">Change limits</button>
        </div>
    </div>
);

/**
 * The turn is one HTTP call, so the only honest thing to show is what the agent
 * is doing in general plus how long it has been doing it. It never claims a
 * phase it cannot observe.
 */
const Thinking = ({ label }: { label?: string }) => {
    const [seconds, setSeconds] = useState(0);

    useEffect(() => {
        const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
        return () => window.clearInterval(timer);
    }, []);

    return (
        <div className="msg" style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="typing" style={{ background: '#303030', borderRadius: 8, padding: '12px 14px', display: 'flex', gap: 4 }}>
                <span />
                <span />
                <span />
            </div>
            <span style={{ fontSize: 12, color: '#666' }}>
                {label || 'Thinking'} · {seconds}s
            </span>
        </div>
    );
};

export default function AgentChat() {
    const ready = useAuthGuard();
    const router = useRouter();
    const session = useSession();
    const bills = useBills();
    const activity = useActivity(100);
    const statement = useStatement(MONTH);
    const findings = useFindings(MONTH);
    const payees = usePayees();
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState('');
    const pay = usePayBill();
    const detect = useDetectSubscriptions();
    const accept = useAcceptSubscription();
    const decision = useCreateDecision();

    const account = useMemo(() => {
        if (typeof window === 'undefined') {
            return '';
        }
        return getVaultMeta()?.address ?? '';
    }, []);
    const [threadId, setThreadId] = useState<string | null>(null);
    const [seeded, setSeeded] = useState(false);
    const [messages, setMessages] = useState<Message[]>([]);
    const [questions, setQuestions] = useState<string[]>([]);
    const [draft, setDraft] = useState('');
    const [turnError, setTurnError] = useState('');
    const [decisionState, setDecisionState] = useState<Record<string, 'stopped' | 'kept'>>({});
    const [urgentError, setUrgentError] = useState('');
    const [payStates, setPayStates] = useState<Record<number, PayState>>({});
    const [tracked, setTracked] = useState<Record<number, Bill>>({});
    const [trackError, setTrackError] = useState('');
    const [toast, setToast] = useState('');
    const sequence = useRef(0);
    const scroller = useRef<HTMLDivElement>(null);
    const detected = useRef(false);

    const billList = useMemo(() => bills.data?.bills ?? [], [bills.data]);
    const activityItems = useMemo(() => activity.data ?? [], [activity.data]);
    const payeeList = useMemo(() => (payees.data ?? []).map(toPayeeTarget), [payees.data]);
    const activeBills = useMemo(() => billList.filter((bill) => bill.status !== 'stopped'), [billList]);
    const candidates = useMemo(
        () => (detect.data ?? []).filter((candidate) => !candidate.existing || tracked[candidate.merchantId]),
        [detect.data, tracked],
    );
    const flaggedFinding = useMemo(
        () => (findings.data ?? []).find((item) => item.kind === 'unused_subscription') ?? null,
        [findings.data],
    );
    const flaggedBill = useMemo(
        () => (flaggedFinding ? activeBills.find((bill) => bill.merchantId === flaggedFinding.merchantId) ?? null : null),
        [activeBills, flaggedFinding],
    );
    const dueBill = useMemo(
        () => activeBills.slice().sort((left, right) => new Date(left.nextDue).getTime() - new Date(right.nextDue).getTime())[0] ?? null,
        [activeBills],
    );

    const loading = session.isPending || bills.isPending || statement.isPending || findings.isPending || activity.isPending;
    const loadError = session.error ?? bills.error ?? statement.error ?? findings.error ?? activity.error;
    const net = statement.data?.net ?? null;
    const empty = messages.length === 0 && candidates.length === 0 && !flaggedFinding && billList.length === 0;
    const hour = new Date().getHours();
    const hello = hour < 5 ? 'Still up' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

    // A month with no movement is not news, so `net === 0` produces no sentence.
    const greeting = empty
        ? `${hello}. I am your payment agent. I read your receipts, bills and session — nothing has moved on this account yet, so there is nothing to flag. Ask me anything, or say "pay <bill>" once a bill exists.`
        : net === null || net === 0
          ? null
          : net < 0
            ? `This month you spent ${formatAmount(Math.abs(net))} more than you earned.${flaggedBill ? ' One thing needs you now:' : ''}`
            : `This month you earned ${formatAmount(net)} more than you spent.${flaggedBill ? ' One thing needs you now:' : ''}`;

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
    }, [messages, questions, payStates, decisionState]);

    // Detection is a read over verified receipts; it writes nothing. One run per
    // visit is enough to know which merchants have no bill yet.
    useEffect(() => {
        if (!ready || detected.current) {
            return;
        }
        detected.current = true;
        detect.mutate(undefined, {
            onError: (reason) => setTurnError(reason instanceof Error ? reason.message : 'Could not read your receipts.'),
        });
    }, [detect, ready]);

    // PulsarFi's rule, followed here: a brand-new chat is only a client id. No
    // row exists until the first send, so opening the page repeatedly cannot
    // create empty conversations or inflate the history.
    useEffect(() => {
        if (!ready || !account || threadId) {
            return;
        }
        const params = new URLSearchParams(window.location.search);
        const wanted = params.get('t');
        const existing = wanted ? loadThread(account, wanted) : null;

        if (existing) {
            setThreadId(existing.id);
            setMessages(existing.messages);
            setSeeded(true);
            return;
        }

        setThreadId(newThreadId());
        setSeeded(true);
    }, [account, ready, threadId]);

    // Persist only once the owner has actually sent something.
    useEffect(() => {
        if (!account || !threadId || !seeded || !messages.some((message) => message.from === 'me')) {
            return;
        }
        saveThread(account, { id: threadId, title: 'New chat', createdAt: Date.now(), updatedAt: Date.now(), messages });
    }, [account, messages, seeded, threadId]);

    if (!ready) {
        return null;
    }

    const nextId = () => {
        sequence.current += 1;
        return sequence.current;
    };

    const sessionKey = session.data?.sessionKey ?? '';
    const revoked = session.data ? !session.data.active : false;
    const total = session.data?.totalCap ?? 0;
    const spent = session.data?.spentTotal ?? 0;
    const remaining = Math.max(0, total - spent);
    const expiry = session.data
        ? new Date(session.data.expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
        : '—';
    const status = revoked ? 'Advise only · cannot pay' : session.data ? `Watching · can pay ${three(remaining)} more until ${expiry}` : 'Reading your session…';

    /** A signed receipt for this merchant, from the owner's real activity rows. */
    const evidenceFor = (bill: Bill) => {
        const item = activityItems.find(
            (entry) => entry.kind === 'out' && entry.merchantId === bill.merchantId && entry.status === 'verified',
        );
        return { present: Boolean(item), verified: item?.status === 'verified' };
    };

    const reasonOf = (reason: unknown) =>
        reason instanceof ApiError || reason instanceof Error ? reason.message : 'The agent could not answer. Nothing moved.';

    const historyOf = (current: Message[]) =>
        current
            .filter((item) => Boolean(item.text))
            .slice(-8)
            .map((item) => ({ from: item.from, text: item.text ?? '' }));

    const ask = async (raw: string) => {
        const clean = raw.trim();
        if (!clean || busy) {
            return;
        }

        setTurnError('');
        const history = historyOf(messages);
        const liveId = nextId();

        setMessages((current) => {
            const base = current.length === 0 && greeting ? [{ id: nextId(), from: 'agent' as const, text: greeting }] : current;
            return [...base, { id: nextId(), from: 'me' as const, text: clean }, { id: liveId, from: 'agent' as const, text: '' }];
        });
        setDraft('');
        setBusy(true);
        setProgress('');

        try {
            const thinking: { role: string; text: string }[] = [];
            let route = '';
            const patchLive = (fields: Partial<{ thinking: { role: string; text: string }[]; route: string; text: string }>) => {
                setMessages((current) => current.map((message) => (message.id === liveId ? { ...message, ...fields } : message)));
            };

            const reply = await sendAgentMessageStream({ message: clean, history }, (event) => {
                if (event.type === 'thinking') {
                    const existing = thinking.find((entry) => entry.role === event.role);
                    if (existing) {
                        existing.text += event.text;
                    } else {
                        thinking.push({ role: event.role, text: event.text });
                    }
                    patchLive({ thinking: thinking.map((entry) => ({ ...entry })) });
                    return;
                }

                if (event.type === 'route') {
                    route = event.route;
                    patchLive({ route: event.route });
                    return;
                }

                if (event.type === 'delta') {
                    setMessages((current) =>
                        current.map((message) => (message.id === liveId ? { ...message, text: `${message.text ?? ''}${event.text}` } : message)),
                    );
                    return;
                }

                if (event.type === 'phase') {
                    // Only the role name, which is a fact, never a sentence about it.
                    setProgress(event.role);
                    return;
                }

                if (event.type === 'tool') {
                    setProgress(`${event.role} · ${event.tool}`);
                }
            });

            setQuestions(reply.questions ?? []);
            setMessages((current) =>
                current.map((message) =>
                    message.id === liveId
                        ? { ...message, text: reply.reply, cards: reply.cards ?? [], thinking: thinking.length > 0 ? thinking : undefined, route: route || undefined }
                        : message,
                ),
            );
        } catch (reason) {
            setMessages((current) => current.filter((message) => message.id !== liveId));
            setTurnError(reasonOf(reason));
        } finally {
            setBusy(false);
            setProgress('');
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

    const track = async (candidate: SubscriptionCandidate) => {
        setTrackError('');
        try {
            const bill = await accept.mutateAsync({
                merchantId: candidate.merchantId,
                amount: candidate.amount,
                intervalDays: candidate.intervalDays,
                nextDue: candidate.nextDue,
                name: candidate.name,
            });
            setTracked((current) => ({ ...current, [candidate.merchantId]: bill }));
            setToast(`${bill.name} is tracked now`);
        } catch (reason) {
            setTrackError(reasonOf(reason));
        }
    };

    const approveAndPay = async (messageId: number, bill: Bill) => {
        setPayStates((current) => ({ ...current, [messageId]: { ap: 'run' } }));
        try {
            const result = await pay.mutateAsync({ billId: bill.id, amount: bill.amount });
            setPayStates((current) => ({ ...current, [messageId]: { ap: 'done', receipt: result.receipt } }));
            setToast(`Paid ${bill.name}`);
        } catch (reason) {
            const missing = reason instanceof ApiError && reason.code === 'agent_key_missing';
            setPayStates((current) => ({
                ...current,
                [messageId]: { ap: 'ask', error: missing ? KEY_MISSING : reasonOf(reason), keyMissing: missing },
            }));
        }
    };

    const renderCard = (messageId: number, card: AgentCard) => {
        if (card.kind === 'list') {
            return <ListCard card={card} />;
        }

        const bill = billList.find((item) => item.id === card.billId) ?? null;
        if (!bill) {
            return null;
        }

        if (card.kind === 'evidence') {
            return (
                <EvidenceCard
                    bill={bill}
                    busy={decision.isPending}
                    error={urgentError}
                    kept={decisionState[bill.id] === 'kept'}
                    onKeep={() => record(bill.id, 'keep', bill.name)}
                    onStop={() => record(bill.id, 'stop', bill.name)}
                    evidence={card.receipt ? { present: true, verified: card.receipt.status === 'verified' } : { present: false, verified: false }}
                    stopped={decisionState[bill.id] === 'stopped'}
                />
            );
        }

        if (card.kind === 'approval') {
            return (
                <ApprovalCard
                    bill={bill}
                    card={card}
                    onApprove={() => approveAndPay(messageId, bill)}
                    onDecline={() => setPayStates((current) => ({ ...current, [messageId]: { ap: 'no' } }))}
                    sessionKey={sessionKey}
                    state={payStates[messageId] ?? { ap: 'ask' }}
                />
            );
        }

        if (card.kind === 'payment' && card.receipt) {
            return (
                <ApprovalCard
                    bill={bill}
                    card={card}
                    onApprove={() => approveAndPay(messageId, bill)}
                    onDecline={() => setPayStates((current) => ({ ...current, [messageId]: { ap: 'no' } }))}
                    sessionKey={sessionKey}
                    state={{ ap: 'done', receipt: card.receipt }}
                />
            );
        }

        return (
            <RefuseCard
                bill={bill}
                card={card}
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

    const chips = [
        ...questions,
        ...(dueBill ? [`Pay ${dueBill.name} now`] : []),
        ...(flaggedBill ? [`Why is ${flaggedBill.name} flagged?`] : []),
    ];

    const header = (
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
    );

    if (loadError || turnError) {
        const reason = loadError instanceof Error ? loadError.message : turnError;
        return (
            <Screen nav={false}>
                <div className="flex h-full flex-col" style={{ background: '#181818' }}>
                    {header}
                    <div className="flex flex-col" style={{ padding: '24px 22px', gap: 12 }}>
                    <div className="ey" style={{ color: '#ff6b5e' }}>Could not reach the agent</div>
                    <div style={{ fontSize: 15, lineHeight: 1.45 }}>{reason}</div>
                    <div style={{ fontSize: 13, lineHeight: 1.45, color: '#969696' }}>Nothing was paid and nothing was changed.</div>
                    <button
                        className="b bp"
                        onClick={() => {
                            setTurnError('');
                            void session.refetch();
                            void bills.refetch();
                            void statement.refetch();
                            void findings.refetch();
                            void activity.refetch();
                        }}
                        style={{ marginTop: 8 }}
                        type="button"
                    >
                        Try again
                    </button>
                    </div>
                </div>
            </Screen>
        );
    }

    if (loading) {
        return (
            <Screen nav={false}>
                <div className="flex h-full flex-col" style={{ background: '#181818' }}>
                    {header}
                    <div className="flex flex-col" style={{ padding: '16px 22px', gap: 10 }}>
                        <div className="small" style={{ alignSelf: 'center', fontSize: 12, color: '#666', padding: '4px 0 6px' }}>
                            Reading your receipts, bills and session
                        </div>
                        <Thinking />
                    </div>
                </div>
            </Screen>
        );
    }

    return (
        <Screen nav={false}>
            <Toast message={toast} />
            <div className="flex h-full flex-col" style={{ background: '#181818' }}>
                {header}

                <div
                    ref={scroller}
                    style={{ flex: 1, overflowY: 'auto', padding: '16px 22px 12px', display: 'flex', flexDirection: 'column', gap: 10 }}
                >
                    <div className="small" style={{ alignSelf: 'center', fontSize: 12, color: '#666', padding: '4px 0 6px' }}>
                        Reads your receipts · pays only inside your limits · asks before acting
                    </div>

                    {messages.length === 0 && greeting ? (
                        <div className="msg" style={{ alignSelf: 'flex-start', maxWidth: '84%', padding: '10px 14px', borderRadius: 8, fontSize: 15, lineHeight: 1.45, background: '#303030' }}>
                            {greeting}
                        </div>
                    ) : null}

                    {flaggedBill ? (
                        <div className="msg" style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
                            <EvidenceCard
                                bill={flaggedBill}
                                busy={decision.isPending}
                                error={urgentError}
                                evidence={evidenceFor(flaggedBill)}
                                kept={decisionState[flaggedBill.id] === 'kept'}
                                onKeep={() => record(flaggedBill.id, 'keep', flaggedBill.name)}
                                onStop={() => record(flaggedBill.id, 'stop', flaggedBill.name)}
                                stopped={decisionState[flaggedBill.id] === 'stopped'}
                            />
                        </div>
                    ) : null}

                    {candidates.map((candidate) => (
                        <div key={`candidate-${candidate.merchantId}`} className="msg" style={{ display: 'flex', flexDirection: 'column' }}>
                            <TrackCard
                                busy={accept.isPending}
                                candidate={candidate}
                                error={trackError}
                                onTrack={() => void track(candidate)}
                                tracked={tracked[candidate.merchantId] ?? null}
                            />
                        </div>
                    ))}

                    {messages.map((message) => {
                        const me = message.from === 'me';
                        return (
                            <div
                                key={message.id}
                                className="msg"
                                style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: me ? 'flex-end' : 'flex-start' }}
                            >
                                {!me && (message.thinking || message.route) ? (
                                    <details
                                        open={busy && message.id === messages[messages.length - 1]?.id}
                                        style={{ maxWidth: '84%', width: '100%', borderLeft: '2px solid #303030', paddingLeft: 10 }}
                                    >
                                        <summary style={{ cursor: 'pointer', fontSize: 12, color: '#969696', listStyle: 'none' }}>
                                            Thinking{message.route ? ` · routed to ${message.route.replace(/_/g, ' ')}` : ''}
                                        </summary>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
                                            {(Array.isArray(message.thinking) ? message.thinking : []).map((entry) => (
                                                <div key={entry.role}>
                                                    <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.6px', color: '#666' }}>{entry.role}</div>
                                                    <div style={{ fontSize: 13, lineHeight: 1.5, color: '#969696', whiteSpace: 'pre-wrap' }}>{entry.text}</div>
                                                </div>
                                            ))}
                                        </div>
                                    </details>
                                ) : null}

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
                                            whiteSpace: 'pre-wrap',
                                        }}
                                    >
                                        {message.text}
                                    </div>
                                ) : null}
                                {(message.cards ?? []).map((card, index) => (
                                    <div key={`${message.id}-${card.kind}-${index}`} style={{ width: '100%' }}>
                                        {renderCard(message.id, card)}
                                    </div>
                                ))}
                            </div>
                        );
                    })}

                    {busy ? <Thinking label={progress} /> : null}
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
                    {chips.length > 0 ? (
                        <div className="chips">
                            {chips.map((chip) => (
                                <button className="chipq" key={chip} onClick={() => void ask(chip)} type="button">
                                    {chip}
                                </button>
                            ))}
                        </div>
                    ) : null}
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
                            disabled={busy}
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
