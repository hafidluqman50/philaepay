/**
 * Amounts arrive from the API in micro units (1 tUSD8 = 1_000_000).
 *
 * `formatToken` is the single money formatter (§3.1 of `0008`). It divides by
 * 1e6, renders the fraction with up to six digits, trims trailing zeros
 * entirely, groups the integer part with commas and always appends the ticker.
 * No string is ever padded to a fixed number of decimals, so `3.000` — read as
 * three thousand in Indonesian notation — cannot occur.
 */

const DEFAULT_TICKER = 'tUSD8';
const NO_BREAK_SPACE = '\u00a0';
const MINUS = '−';

const groupThousands = (value: number): string => value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

const fractionOf = (micros: number): string => {
    const digits = String(micros % 1_000_000).padStart(6, '0').replace(/0+$/, '');
    return digits ? `.${digits}` : '';
};

const tickerSuffix = (ticker: string): string => (ticker ? `${NO_BREAK_SPACE}${ticker}` : '');

const oneDecimal = (value: number): string => value.toFixed(1).replace(/\.0$/, '');

/** `3_000_000 -> '3 tUSD8'`, `3_250_000 -> '3.25 tUSD8'`, `1_234_500_000 -> '1,234.5 tUSD8'`. */
export function formatToken(micros: number, options?: { ticker?: string }): string {
    const value = Math.round(micros);
    const whole = Math.floor(Math.abs(value) / 1_000_000);
    const sign = value < 0 ? MINUS : '';
    const number = `${sign}${groupThousands(whole)}${fractionOf(Math.abs(value))}`;
    return `${number}${tickerSuffix(options?.ticker ?? DEFAULT_TICKER)}`;
}

/** Abbreviated form for chart labels only: `1_500_000_000 -> '1.5k tUSD8'`. */
export function formatTokenShort(micros: number, options?: { ticker?: string }): string {
    const ticker = options?.ticker ?? DEFAULT_TICKER;
    const tokens = Math.abs(micros) / 1_000_000;
    const sign = micros < 0 ? MINUS : '';
    const scaled = (divisor: number, suffix: string): string => `${sign}${oneDecimal(tokens / divisor)}${suffix}${tickerSuffix(ticker)}`;
    if (tokens >= 1_000_000_000) {
        return scaled(1_000_000_000, 'B');
    }
    if (tokens >= 1_000_000) {
        return scaled(1_000_000, 'M');
    }
    if (tokens >= 1_000) {
        return scaled(1_000, 'k');
    }
    return formatToken(micros, options);
}

/** Same rule with an explicit leading minus, for numbers read as a delta. */
export function formatSignedToken(micros: number, options?: { ticker?: string }): string {
    const sign = micros < 0 ? MINUS : '';
    return `${sign}${formatToken(Math.abs(micros), options)}`;
}

/**
 * Legacy entry point. Without a `decimals` argument it delegates to
 * `formatToken` and only drops the ticker, so call sites still print a bare
 * number without growing their own rounding rule. A fixed `decimals` value is
 * kept for the two call sites this plan does not own (`agent/chat` and
 * `merchant/[id]`), which ask for three decimals in chart-like labels.
 */
export function formatAmount(amount: number, decimals?: number): string {
    if (decimals === undefined) {
        return formatToken(amount, { ticker: '' });
    }
    return (amount / 1_000_000).toFixed(decimals);
}

/** `2 Dec 2026, 08:12` — the Receipt date line. */
export function formatDateTime(value: string): string {
    const date = new Date(value);
    const day = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
    return `${day}, ${time}`;
}

export function shortAddress(address: string): string {
    if (address.length < 10) {
        return address;
    }
    return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function monthKey(value = new Date()): string {
    return value.toISOString().slice(0, 7);
}

export function monthLabel(value: string): string {
    const [year, month] = value.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-GB', {
        month: 'short',
        year: 'numeric',
    });
}

/** The current statement month, in the same shape the API expects. */
export const currentMonth = (): string => {
    const now = new Date();
    return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
};

export function relativeDays(value: string, now = new Date()): number {
    const target = new Date(value).getTime();
    return Math.max(0, Math.ceil((target - now.getTime()) / 86_400_000));
}

export function relativeTime(value: string): string {
    const date = new Date(value);
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
