'use client';

import { useEffect, useState } from 'react';

/**
 * The visible half of a submit that takes seconds: what is happening now, how
 * long it has been happening, and — once it fails — why.
 *
 * The clock is display only. Nothing here advances a phase; the caller drives
 * the phase from the work itself, so the label can never run ahead of reality.
 */
export type SubmitPhase = { key: string; label: string };

export function useElapsed(startedAt: number | null): number {
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        if (startedAt === null) {
            return;
        }
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [startedAt]);

    return startedAt === null ? 0 : Math.max(0, Math.floor((now - startedAt) / 1000));
}

export function SubmitState({ phases, active, startedAt }: { phases: SubmitPhase[]; active: string; startedAt: number | null }) {
    const elapsed = useElapsed(startedAt);
    const index = phases.findIndex((phase) => phase.key === active);

    if (index < 0) {
        return null;
    }

    return (
        <div className="flex flex-col gap-8" role="status" aria-live="polite">
            <div className="flex items-center justify-between gap-12">
                <span className="text-[13px] text-ink">{phases[index].label}</span>
                <span className="font-mono text-[12px] text-muted">{elapsed}s</span>
            </div>
            <div className="flex gap-4">
                {phases.map((phase, position) => (
                    <span
                        className={`h-[3px] flex-1 rounded-pill transition-colors duration-300 ${
                            position < index ? 'bg-green' : position === index ? 'bg-red' : 'bg-surface'
                        }`}
                        key={phase.key}
                    />
                ))}
            </div>
        </div>
    );
}

export function SubmitError({ message, onRetry }: { message: string; onRetry: () => void }) {
    return (
        <div className="flex flex-col gap-8 rounded-card bg-surface p-12" role="alert">
            <span className="text-[13px] leading-[1.4] text-red-text">{message}</span>
            <button className="self-start text-[13px] font-[600] text-ink underline" onClick={onRetry} type="button">
                Try again
            </button>
        </div>
    );
}
