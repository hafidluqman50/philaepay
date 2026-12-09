'use client';

import { useState } from 'react';
import { Sheet } from '@/components/Overlay';

/**
 * The owner says what a payment means. Nothing here guesses: the two choices are
 * the only two labels the system has, and a recurring one needs the interval that
 * decides the next due date.
 */
export function LabelSheet({
    open,
    onClose,
    onSave,
    busy,
    error,
    payee,
    amountText,
}: {
    open: boolean;
    onClose: () => void;
    onSave: (input: { kind: 'recurring' | 'one_time'; intervalDays?: number }) => void;
    busy: boolean;
    error: string;
    payee: string;
    amountText: string;
}) {
    const [kind, setKind] = useState<'recurring' | 'one_time'>('recurring');
    const [interval, setInterval] = useState(30);

    return (
        <Sheet open={open} onClose={onClose}>
            <div className="ey">Label this payment</div>
            <div className="row">
                <div className="min-w-0">
                    <div className="text-[17px] font-[600]">{payee}</div>
                    <div className="text-[13px] text-muted">{amountText}</div>
                </div>
            </div>

            <div className="flex flex-col gap-8">
                <button
                    aria-pressed={kind === 'recurring'}
                    className={`flex min-h-48 items-center justify-between rounded-card px-14 text-left ${kind === 'recurring' ? 'bg-surface ring-1 ring-inset ring-red' : 'bg-surface'}`}
                    onClick={() => setKind('recurring')}
                    type="button"
                >
                    <span>
                        <span className="block text-[15px] font-[600]">Recurring</span>
                        <span className="block text-[12px] text-muted">Creates a bill with the next due date</span>
                    </span>
                    {kind === 'recurring' ? <span className="ok">✓</span> : null}
                </button>

                {kind === 'recurring' ? (
                    <label className="flex items-center justify-between gap-12 rounded-card bg-surface px-14 py-12 text-[13px] text-muted">
                        Every
                        <span className="flex items-center gap-8">
                            <input
                                className="in w-[72px] text-center"
                                min={1}
                                max={366}
                                onChange={(event) => setInterval(Number(event.target.value) || 0)}
                                type="number"
                                value={interval}
                            />
                            days
                        </span>
                    </label>
                ) : null}

                <button
                    aria-pressed={kind === 'one_time'}
                    className={`flex min-h-48 items-center justify-between rounded-card px-14 text-left ${kind === 'one_time' ? 'bg-surface ring-1 ring-inset ring-red' : 'bg-surface'}`}
                    onClick={() => setKind('one_time')}
                    type="button"
                >
                    <span>
                        <span className="block text-[15px] font-[600]">One-time</span>
                        <span className="block text-[12px] text-muted">No bill, no renewal</span>
                    </span>
                    {kind === 'one_time' ? <span className="ok">✓</span> : null}
                </button>
            </div>

            {error ? <div className="text-[13px] leading-[1.45] text-red-text">{error}</div> : null}

            <button
                className="b bp"
                disabled={busy || (kind === 'recurring' && (interval < 1 || interval > 366))}
                onClick={() => onSave({ kind, intervalDays: kind === 'recurring' ? interval : undefined })}
                type="button"
            >
                {busy ? 'Saving…' : kind === 'recurring' ? 'Create the bill' : 'Save as one-time'}
            </button>
        </Sheet>
    );
}
