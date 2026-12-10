'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useReducer, useState } from 'react';
import { Sheet } from '@/components/Overlay';
import { relayPayment } from '@/lib/api';
import { ensureRouterAllowance, sendTransfer, signMerchantPayment } from '@/lib/chain';
import { formatToken, shortAddress } from '@/lib/format';
import { canRetry, hashOf, isInFlight, reduceTx } from '@/lib/tx';
import type { TxPhase } from '@/lib/tx';
import { getWalletSession } from '@/lib/wallet';
import type { PayeeTarget } from './payees';

type PayConfirmSheetProps = {
    open: boolean;
    onClose: () => void;
    payee: PayeeTarget | null;
    amount: number;
    balance: number;
    account: string;
};

const EXPLORER = 'https://explorer-test.qday.info/tx/';

/** The four named moments of §2.6, in the order the work happens. */
const MOMENTS = [
    { key: 'signed', label: 'Signature created on this device' },
    { key: 'submitted', label: 'Sent to the relayer' },
    { key: 'hash', label: 'Transaction hash received' },
    { key: 'confirmed', label: 'Confirmed on Aevum' },
] as const;

/**
 * How far the four moments have got. `done` counts the moments the phase has
 * proven, `running` names the one in progress (1-based), and nothing is marked
 * done before its work finished: while `signing` the signature does not exist
 * yet, and `confirmed` is only reached when the backend answered after waiting
 * for the receipt.
 */
const progressOf = (phase: TxPhase): { done: number; running: number | null } => {
    switch (phase.kind) {
        case 'confirm':
            return { done: 0, running: null };
        case 'signing':
            return { done: 0, running: 1 };
        case 'signed':
            return { done: 1, running: 2 };
        case 'submitting':
            return { done: 2, running: 3 };
        case 'pending':
            return { done: 3, running: 4 };
        case 'confirmed':
            return { done: MOMENTS.length, running: null };
        case 'failed':
            // A failure that carries a hash was submitted and the hash arrived;
            // a failure without one proves nothing past the press.
            return { done: phase.txHash ? 3 : 0, running: null };
    }
};

const stepOf = (phase: TxPhase, index: number): 'done' | 'now' | 'todo' => {
    const { done, running } = progressOf(phase);
    if (index <= done) {
        return 'done';
    }
    return running === index ? 'now' : 'todo';
};

const headline = (phase: TxPhase): string => {
    switch (phase.kind) {
        case 'confirm':
            return 'Confirm payment';
        case 'signing':
            return 'Signing with your ML-DSA key';
        case 'signed':
            return 'Signed on this device. Not sent yet.';
        case 'submitting':
            return 'Sent to the relayer. Waiting for a transaction hash.';
        case 'pending':
            return 'Hash received. Waiting for inclusion.';
        case 'confirmed':
            return 'Confirmed';
        case 'failed':
            return phase.txHash ? 'Sent, not confirmed' : 'Not sent';
    }
};

const formatElapsed = (ms: number): string => {
    const total = Math.max(0, Math.floor(ms / 1000));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return minutes > 0 ? `${minutes}m ${String(seconds).padStart(2, '0')}s` : `${total}s`;
};

/**
 * A clock, not a step. It reports how long the current wait has lasted and never
 * advances a phase; no timer of any kind schedules progress in this file.
 */
const useElapsed = (startedAt: number | null): number | null => {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (startedAt === null) {
            return;
        }
        setNow(Date.now());
        const tick = window.setInterval(() => setNow(Date.now()), 250);
        return () => window.clearInterval(tick);
    }, [startedAt]);
    return startedAt === null ? null : Math.max(0, now - startedAt);
};

const startedAtOf = (phase: TxPhase): number | null => {
    if (phase.kind === 'signing' || phase.kind === 'signed' || phase.kind === 'submitting' || phase.kind === 'pending') {
        return phase.startedAt;
    }
    return null;
};

/**
 * The progress block from §5.3: the phase as text, the elapsed clock, the four
 * named moments, and the hash only when the machine holds one.
 */
const TxProgress = ({ phase, elapsed }: { phase: TxPhase; elapsed: number | null }) => {
    const failed = phase.kind === 'failed';
    const hash = hashOf(phase);
    return (
        <>
            <div className="flex items-center justify-between gap-12">
                <div className={`text-[15px] leading-[1.4] ${failed ? 'text-red-text' : 'text-ink'}`} role="status">
                    {headline(phase)}
                </div>
                {elapsed !== null ? (
                    <div className="shrink-0 font-mono text-[13px] text-muted">{formatElapsed(elapsed)}</div>
                ) : null}
            </div>

            <div className="flex flex-col gap-8">
                {MOMENTS.map((moment, index) => {
                    const step = stepOf(phase, index + 1);
                    return (
                        <div key={moment.key} className="flex items-center gap-12 text-[14px]">
                            {step === 'done' ? <span className="pop flex h-[20px] w-[20px] items-center justify-center rounded-pill bg-green text-[12px]">✓</span> : null}
                            {step === 'now' ? <span className="spin m-[2px] h-[20px] w-[20px] rounded-pill border-2 border-outline border-t-red" /> : null}
                            {step === 'todo' ? <span className="m-[2px] h-[20px] w-[20px] rounded-pill border-2 border-surface" /> : null}
                            <span className={step === 'todo' ? 'text-outline' : step === 'now' ? 'text-ink' : 'text-soft'}>{moment.label}</span>
                        </div>
                    );
                })}
            </div>

            {/* The hash is printed only when the machine holds one (§3.3). */}
            {hash ? (
                <a
                    className="flex items-center justify-between gap-12 rounded-card bg-surface px-14 py-12 font-mono text-[12px] text-red-text underline"
                    href={`${EXPLORER}${hash}`}
                    rel="noreferrer"
                    target="_blank"
                >
                    <span className="truncate">{shortAddress(hash)}</span>
                    <span className="shrink-0">↗</span>
                </a>
            ) : (
                <div className="text-[12px] leading-[1.45] text-muted">No transaction hash yet. Nothing has been confirmed.</div>
            )}
        </>
    );
};

/**
 * Lets the browser paint the phase that was just set, once. It advances
 * nothing — the phase was already moved by work that finished — and it is not a
 * timer: the payment continues on the very next frame.
 */
const paintOnce = (): Promise<void> =>
    new Promise((resolve) => {
        if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
            resolve();
            return;
        }
        window.requestAnimationFrame(() => resolve());
    });

const PayConfirmSheet = ({ open, onClose, payee, amount, balance, account }: PayConfirmSheetProps) => {
    const [phase, dispatch] = useReducer(reduceTx, { kind: 'confirm' } as TxPhase);
    const [error, setError] = useState('');
    const router = useRouter();
    const queryClient = useQueryClient();
    const payeeKey = payee?.key ?? '';
    const elapsed = useElapsed(startedAtOf(phase));

    useEffect(() => {
        if (!open) {
            return;
        }
        setError('');
        dispatch({ type: 'reset' });
    }, [open, amount, payeeKey]);

    if (!payee) {
        return null;
    }

    const after = Math.max(0, balance - amount);
    const isMerchant = payee.kind === 'merchant';
    const note = isMerchant ? 'Amount you entered' : 'Plain transfer';
    const receiptLine = isMerchant
        ? 'Your receipt is recorded on Aevum with the payment. You will see it right after paying.'
        : 'No receipt: this is not a registered shop. Check the address, a send cannot be undone.';
    const locked = !getWalletSession();
    const working = isInFlight(phase);

    const unlock = () => {
        const next = `${window.location.pathname}${window.location.search}`;
        onClose();
        router.push(`/app/unlock?next=${encodeURIComponent(next)}`);
    };

    const goHome = () => {
        onClose();
        router.push('/app/home');
    };

    const close = () => {
        // While the request may still land the sheet stays open: closing it would
        // hide the only place that can report the outcome.
        if (working) {
            return;
        }
        onClose();
    };

    /**
     * One press creates one signature; the reducer ignores a repeated `start`.
     * Every phase change below is reported by work that actually finished:
     *
     *   start     -> the wallet is unlocked and signing begins
     *   signed    -> the ML-DSA signature exists and nothing has been sent
     *   submitted -> the request has been handed to the relayer
     *   hash      -> the backend returned a transaction hash
     *   confirmed -> the backend returned after waiting for the receipt
     *
     * The two steps are awaited separately on purpose: `useSendSelfPayment` and
     * `useSendTransfer` bundle signing and relaying into one promise, which cannot
     * express "signed, not sent". These are the same library calls in the same
     * order, so no payment logic lives in this component.
     */
    const pay = async () => {
        if (amount <= 0) {
            return;
        }
        if (amount > balance) {
            setError(`More than your balance of ${formatToken(balance)}`);
            return;
        }
        if (locked) {
            unlock();
            return;
        }
        setError('');
        dispatch({ type: 'start' });
        try {
            if (isMerchant) {
                await ensureRouterAllowance(amount);
                const signed = await signMerchantPayment({
                    merchantId: payee.merchantId ?? 0,
                    to: payee.to,
                    amount,
                    category: payee.category,
                });
                dispatch({ type: 'signed', at: Date.now() });
                // One paint, so "Signed on this device. Not sent yet." is actually
                // on screen before the request is handed over. Nothing is advanced
                // by waiting: the signature already exists.
                await paintOnce();
                dispatch({ type: 'submitted' });
                const receipt = await relayPayment(signed);
                dispatch({ type: 'hash', txHash: receipt.txHash });
                dispatch({ type: 'confirmed', receipt });
            } else {
                const sent = await sendTransfer(payee.to, amount);
                // `sendTransfer` signs and submits in one call, so its signature
                // boundary is not observable from here. The remaining events are
                // dispatched only once they are facts, and all in one tick, so the
                // sheet never claims "not sent yet" for a transfer already gone.
                dispatch({ type: 'signed', at: Date.now() });
                dispatch({ type: 'submitted' });
                dispatch({ type: 'hash', txHash: sent.txHash });
                dispatch({ type: 'confirmed' });
            }
            // Money moved: every cached view of it is now old.
            void queryClient.invalidateQueries();
        } catch (reason) {
            dispatch({ type: 'failed', reason: reason instanceof Error ? reason.message : 'Payment failed' });
        }
    };

    const context = (
        <>
            <div className="row">
                <div className="min-w-0">
                    <div className="text-[20px] font-[600]">{payee.name}</div>
                    <div className="text-[13px] text-muted">{note} · {shortAddress(payee.to)}</div>
                </div>
                <div className="font-[300] text-[28px]">{formatToken(amount)}</div>
            </div>
            <div className="flex flex-col">
                <div className="kv" style={{ borderColor: '#303030', fontSize: 14 }}>
                    <span className="text-muted">From</span>
                    <span>{account ? `${shortAddress(account)} · ` : ''}{formatToken(balance)} → {formatToken(after)}</span>
                </div>
                <div className="kv" style={{ borderBottom: 0, borderColor: '#303030', fontSize: 14 }}>
                    <span className="text-muted">Network fee</span>
                    <span>0 · relayer pays gas</span>
                </div>
            </div>
        </>
    );

    if (phase.kind === 'confirm') {
        return (
            <Sheet open={open} onClose={close}>
                <div className="ey">Confirm payment</div>
                {context}
                <div className="flex items-start gap-8 text-[13px] leading-[1.45] text-muted">
                    {isMerchant ? <span className="ok shrink-0">Receipt</span> : <span className="no shrink-0">No receipt</span>}
                    <span>{receiptLine}</span>
                </div>
                {error ? <div className="text-[13px] leading-[1.45] text-red-text">{error}</div> : null}
                <button className="b bp" onClick={pay} type="button">
                    {locked ? 'Unlock to pay' : 'Confirm and sign'}
                </button>
            </Sheet>
        );
    }

    const failed = phase.kind === 'failed';
    const confirmed = phase.kind === 'confirmed';

    return (
        <Sheet open={open} onClose={close}>
            <div className="ey">{failed ? 'Payment' : 'Processing'}</div>
            {context}

            <TxProgress elapsed={elapsed} phase={phase} />

            {failed && phase.kind === 'failed' ? (
                <>
                    <div className="text-[13px] leading-[1.45] text-red-text">{phase.reason}</div>
                    {canRetry(phase) ? (
                        <button className="b bp" onClick={pay} type="button">Try again</button>
                    ) : (
                        <div className="text-[12px] leading-[1.45] text-muted">
                            This was already submitted. Retrying would send it twice; check the transaction above before paying again.
                        </div>
                    )}
                    <button className="b bg" onClick={onClose} type="button">Close</button>
                </>
            ) : null}

            {confirmed && phase.kind === 'confirmed' ? (
                <>
                    <div className="text-[13px] leading-[1.45] text-muted">
                        {phase.receipt
                            ? `Paid ${formatToken(phase.receipt.amount)} to ${payee.name}. The shop signed your receipt.`
                            : `Sent ${formatToken(amount)} to ${payee.name} · no receipt`}
                    </div>
                    {phase.receipt ? (
                        <Link className="b bw" href={`/app/receipts/${phase.receipt.digest}`}>View receipt</Link>
                    ) : null}
                    <button className="b bp" onClick={goHome} type="button">Back to home</button>
                </>
            ) : null}

            {working ? (
                <div className="text-[12px] leading-[1.45] text-muted">
                    Keep this open. It closes only after the relayer answers.
                </div>
            ) : null}
        </Sheet>
    );
};

export { PayConfirmSheet, TxProgress };
