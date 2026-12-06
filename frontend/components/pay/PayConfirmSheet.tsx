'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { getWalletSession } from '@/lib/wallet';
import { Sheet } from '@/components/Overlay';
import { useSendSelfPayment, useSendToken } from '@/hooks/queries';
import type { Receipt } from '@/lib/types';
import { formatMicros } from './money';
import type { PayeeTarget } from './payees';

type PayConfirmSheetProps = {
    open: boolean;
    onClose: () => void;
    payee: PayeeTarget | null;
    amount: number;
    balance: number;
    account: string;
};

const MERCHANT_STEPS = ['Signing on this device', 'Relayer submits to Aevum', 'Checking the merchant receipt'];
const SEND_STEPS = ['Signing on this device', 'Relayer submits to Aevum', 'Confirmed on Aevum'];

const brief = (value: string): string => (value.length > 16 ? `${value.slice(0, 6)}…${value.slice(-4)}` : value);

const PayConfirmSheet = ({ open, onClose, payee, amount, balance, account }: PayConfirmSheetProps) => {
    const [phase, setPhase] = useState<'confirm' | 'signing' | 'done'>('confirm');
    const [step, setStep] = useState(0);
    const [error, setError] = useState('');
    const [receipt, setReceipt] = useState<Receipt | null>(null);
    const [sendTx, setSendTx] = useState('');
    const [password, setPassword] = useState('');
    const [needsPassword, setNeedsPassword] = useState(false);
    const timers = useRef<number[]>([]);
    const payeeKey = payee?.key ?? '';
    const merchantPayment = useSendSelfPayment();
    const transfer = useSendToken();

    const stopTimers = () => {
        timers.current.forEach((id) => window.clearTimeout(id));
        timers.current = [];
    };

    const later = (run: () => void, delay: number) => {
        timers.current.push(window.setTimeout(run, delay));
    };

    useEffect(() => {
        if (!open) {
            return;
        }
        stopTimers();
        setPhase('confirm');
        setStep(0);
        setError('');
        setReceipt(null);
        setSendTx('');
        setPassword('');
        setNeedsPassword(!getWalletSession());
        return stopTimers;
    }, [open, amount, payeeKey]);

    if (!payee) {
        return null;
    }

    const isMerchant = payee.kind === 'merchant';
    const after = Math.max(0, balance - amount);
    const note = isMerchant ? 'Amount you entered' : 'Plain transfer';
    const receiptLine = isMerchant
        ? 'The shop signs your receipt. You will see it right after paying.'
        : 'No receipt: this is not a registered shop. Check the address, a send cannot be undone.';
    const steps = isMerchant ? MERCHANT_STEPS : SEND_STEPS;

    const confirm = async () => {
        if (amount <= 0) {
            return;
        }
        if (amount > balance) {
            setError(`More than your balance of ${formatMicros(balance)}`);
            return;
        }
        if (isMerchant && !getWalletSession() && !password) {
            setNeedsPassword(true);
            setError('Enter your device password to sign this payment.');
            return;
        }
        const startedAt = Date.now();
        setPhase('signing');
        setStep(0);
        setError('');
        later(() => setStep(1), 800);
        later(() => setStep(2), 1700);
        later(() => setStep(3), 2600);
        try {
            if (!isMerchant) {
                const sent = await transfer.mutateAsync({ to: payee.to, amount });
                later(() => {
                    setSendTx(sent.txHash);
                    setPhase('done');
                }, Math.max(0, 2600 - (Date.now() - startedAt)));
                return;
            }

            const result = await merchantPayment.mutateAsync({
                merchantId: payee.merchantId ?? 0,
                to: payee.to,
                amount,
                category: payee.category,
                account,
                password,
            });
            later(() => {
                setReceipt(result);
                setPhase('done');
            }, Math.max(0, 2600 - (Date.now() - startedAt)));
        } catch (reason) {
            stopTimers();
            setPhase('confirm');
            setError(reason instanceof Error ? reason.message : 'Payment failed');
        }
    };

    const close = () => {
        if (phase === 'signing') {
            return;
        }
        onClose();
    };

    return (
        <Sheet open={open} onClose={close}>
            {phase === 'confirm' ? (
                <>
                    <div className="ey">Confirm payment</div>
                    <div className="row">
                        <div className="min-w-0">
                            <div className="text-[20px] font-[600]">{payee.name}</div>
                            <div className="text-[13px] text-muted">{note}</div>
                        </div>
                        <div className="font-[300] text-[32px]">{formatMicros(amount)}</div>
                    </div>
                    <div className="flex flex-col">
                        <div className="kv" style={{ borderColor: '#303030', fontSize: 14 }}>
                            <span className="text-muted">From</span>
                            <span>
                                Main · {formatMicros(balance)} → {formatMicros(after)}
                            </span>
                        </div>
                        <div className="kv" style={{ borderBottom: 0, borderColor: '#303030', fontSize: 14 }}>
                            <span className="text-muted">Network fee</span>
                            <span>0 · relayer pays gas</span>
                        </div>
                    </div>
                    <div className="flex items-start gap-8 text-[13px] leading-[1.45] text-muted">
                        {isMerchant ? <span className="ok shrink-0">Receipt</span> : <span className="no shrink-0">No receipt</span>}
                        <span>{receiptLine}</span>
                    </div>
                    {isMerchant && needsPassword ? (
                        <label className="flex flex-col gap-[6px] text-[12px] leading-[normal] text-muted">
                            Device password
                            <input
                                className="h-48 w-full rounded-input bg-canvas px-14 text-[16px]! font-[400]! text-ink outline-none"
                                onChange={(event) => setPassword(event.target.value)}
                                placeholder="Unlock this wallet"
                                type="password"
                                value={password}
                            />
                        </label>
                    ) : null}
                    {error ? <div className="text-[13px] leading-[1.45] text-red-text">{error}</div> : null}
                    <button className="b bp" onClick={confirm} type="button">Confirm and sign</button>
                </>
            ) : null}

            {phase === 'signing' ? (
                <>
                    <div className="ey">Processing</div>
                    <div className="flex flex-col gap-12 text-[15px]">
                        {steps.map((label, index) => (
                            <div key={label} className="flex items-center gap-12">
                                {index < step ? <span className="pop flex h-[20px] w-[20px] items-center justify-center rounded-pill bg-green text-[12px]">✓</span> : null}
                                {index === step ? <span className="spin m-[2px] h-[20px] w-[20px] rounded-pill border-2 border-outline border-t-red" /> : null}
                                {index > step ? <span className="m-[2px] h-[20px] w-[20px] rounded-pill border-2 border-surface" /> : null}
                                <span className={index <= step ? 'text-ink' : 'text-outline'}>{label}</span>
                            </div>
                        ))}
                    </div>
                </>
            ) : null}

            {phase === 'done' ? (
                <>
                    <div className="flex flex-col items-center gap-10 py-8">
                        <span className="pop flex h-[56px] w-[56px] items-center justify-center rounded-pill bg-green text-[26px]">✓</span>
                        <div className="text-[20px] font-[600]">{isMerchant ? 'Paid, receipt verified' : 'Sent'}</div>
                        <div className="text-[13px] text-muted">
                            {receipt ? `${formatMicros(receipt.amount)} tUSD8 to ${payee.name}` : `${formatMicros(amount)} tUSD8 to ${payee.name}`}
                            {isMerchant ? '' : ' · no receipt'}
                        </div>
                        {isMerchant && receipt ? (
                            <div className="text-center font-mono text-[12px] text-muted">
                                Receipt {brief(receipt.digest)} · tx {brief(receipt.txHash)}
                            </div>
                        ) : null}
                        {!isMerchant && sendTx ? (
                            <div className="text-center font-mono text-[12px] text-muted">tx {brief(sendTx)}</div>
                        ) : null}
                    </div>
                    {isMerchant && receipt ? (
                        <Link className="b bw" href={`/app/receipts/${receipt.digest}`}>View receipt</Link>
                    ) : null}
                </>
            ) : null}
        </Sheet>
    );
};

export { PayConfirmSheet };
