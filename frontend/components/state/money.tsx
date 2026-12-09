import type React from 'react';
import { formatToken } from '@/lib/format';

/**
 * The shared amount renderer from `0008` §3.1 / §3.2.
 *
 * Money is printed through this component everywhere, so the ticker is always
 * present and no call site can pad decimals by hand: `3.000` is not expressible
 * here. The number and the ticker are separate spans only so the ticker can sit
 * at a smaller size; the string itself comes from `formatToken`, the single
 * rounding rule.
 */
type MoneyTone = 'ink' | 'green' | 'red' | 'muted';

const TONE: Record<MoneyTone, string> = {
    ink: 'text-ink',
    green: 'text-green-text',
    red: 'text-red-text',
    muted: 'text-muted',
};

const split = (rendered: string, ticker: string): { number: string; ticker: string } => {
    const suffix = ticker ? `\u00a0${ticker}` : '';
    if (suffix && rendered.endsWith(suffix)) {
        return { number: rendered.slice(0, -suffix.length), ticker };
    }
    return { number: rendered, ticker: '' };
};

/** `3 tUSD8` in one string, for a sentence or a list cell. */
const Money = ({
    micros,
    ticker,
    tone = 'ink',
    className = '',
}: {
    micros: number;
    ticker?: string;
    tone?: MoneyTone;
    className?: string;
}) => <span className={`${TONE[tone]} ${className}`}>{formatToken(micros, { ticker })}</span>;

/**
 * A headline amount: the number large, the ticker small beside it. Used by the
 * receipt, the statement tiles and the amount page.
 */
const MoneyFigure = ({
    micros,
    ticker,
    size = 52,
    tickerSize = 16,
    tone = 'ink',
    className = '',
}: {
    micros: number;
    ticker?: string;
    size?: number;
    tickerSize?: number;
    tone?: MoneyTone;
    className?: string;
}) => {
    const resolved = ticker ?? 'tUSD8';
    const parts = split(formatToken(micros, { ticker: resolved }), resolved);
    return (
        <span className={`${TONE[tone]} ${className}`} style={{ fontSize: size, fontWeight: 300, lineHeight: 1.1 }}>
            {parts.number}
            {parts.ticker ? (
                <span className="text-muted" style={{ fontSize: tickerSize, fontWeight: 400 }}>
                    {`\u00a0${parts.ticker}`}
                </span>
            ) : null}
        </span>
    );
};

export { Money, MoneyFigure };
export type { MoneyTone };
