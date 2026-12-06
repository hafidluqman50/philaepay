'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Button } from './Button';
import { Sheet } from './Overlay';
import { useIntent, usePayees, useSubmitPayment } from '@/hooks/queries';
import { formatAmount } from '@/lib/format';
import type { Receipt } from '@/lib/types';

type PaySheetProps = {
    open: boolean;
    onClose: () => void;
    onPaid: () => void;
};

const STEPS = ['Signing on this device', 'Relayer submits to Aevum', 'Checking the merchant receipt'];

const PaySheet = ({ open, onClose, onPaid }: PaySheetProps) => {
    const intent = useIntent(open);
    const payees = usePayees();
    const payment = useSubmitPayment();
    const [phase, setPhase] = useState<'confirm' | 'processing' | 'done'>('confirm');
    const [step, setStep] = useState(0);
    const [receipt, setReceipt] = useState<Receipt | null>(null);
    const [error, setError] = useState('');
    const timers = useRef<number[]>([]);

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
        setReceipt(null);
        setError('');
        return stopTimers;
    }, [open]);

    const data = intent.data;
    const merchant = data
        ? (payees.data ?? []).find((payee) => payee.merchantId === data.merchantId)?.name ?? `Shop #${data.merchantId}`
        : '';
    const failure = error || (intent.error instanceof Error ? intent.error.message : '');

    const confirm = async () => {
        if (!data) {
            return;
        }
        const startedAt = Date.now();
        setPhase('processing');
        setStep(0);
        setError('');
        later(() => setStep(1), 800);
        later(() => setStep(2), 1700);
        later(() => setStep(3), 2600);
        try {
            const result = await payment.mutateAsync({
                merchantId: data.merchantId,
                to: data.to,
                amount: data.amount,
                category: data.category,
                digest: data.digest,
            });
            later(() => {
                setReceipt(result);
                setPhase('done');
                onPaid();
            }, Math.max(0, 2600 - (Date.now() - startedAt)));
        } catch (reason) {
            stopTimers();
            setError(reason instanceof Error ? reason.message : 'Payment failed');
            setPhase('confirm');
        }
    };

    return (
        <Sheet open={open} onClose={onClose}>
            {phase === 'confirm' ? (
                <>
                    <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Pay merchant</div>
                    <div className="flex items-center justify-between gap-12">
                        <div>
                            <div className="font-[600] text-[20px]">{data ? merchant : 'Loading…'}</div>
                            <div className="text-[13px] text-muted">Receipt included</div>
                        </div>
                        <div className="font-[300] text-[32px]">{data ? formatAmount(data.amount, 3) : '—'}</div>
                    </div>
                    <div className="text-[13px] leading-[1.45] text-muted">You sign once. The relayer pays the gas, the merchant signs your receipt.</div>
                    {failure ? <div className="text-[12px] text-red-text">{failure}</div> : null}
                    <Button onClick={confirm}>Confirm and sign</Button>
                </>
            ) : null}

            {phase === 'processing' ? (
                <>
                    <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Processing</div>
                    <div className="flex flex-col gap-12 text-[15px]">
                        {STEPS.map((label, index) => (
                            <div key={label} className="flex items-center justify-start gap-12">
                                {index < step ? <span className="pop flex h-[20px] w-[20px] items-center justify-center rounded-pill bg-green text-[12px]">✓</span> : null}
                                {index === step ? <span className="spin mx-[2px] h-[16px] w-[16px] rounded-pill border-2 border-outline border-t-red" /> : null}
                                {index > step ? <span className="mx-[2px] h-[16px] w-[16px] rounded-pill border-2 border-surface" /> : null}
                                <span className={`leading-[1.5] ${index <= step ? 'text-ink' : 'text-outline'}`}>{label}</span>
                            </div>
                        ))}
                    </div>
                </>
            ) : null}

            {phase === 'done' ? (
                <>
                    <div className="flex flex-col items-center gap-10 py-8">
                        <span className="pop flex h-[56px] w-[56px] items-center justify-center rounded-pill bg-green text-[26px]">✓</span>
                        <div className="font-[600] text-[20px]">Paid, receipt verified</div>
                        <div className="text-[13px] text-muted">{receipt ? `${formatAmount(receipt.amount, 3)} tUSD8 to ${merchant}` : merchant}</div>
                    </div>
                    {receipt ? (
                        <Link className="flex min-h-48 items-center justify-center rounded-button bg-white px-16 font-[600] text-[14px] tracking-[.4px] text-canvas transition active:scale-[.97]" href={`/app/receipts/${receipt.digest}`}>
                            View receipt
                        </Link>
                    ) : null}
                </>
            ) : null}
        </Sheet>
    );
};

export { PaySheet };
