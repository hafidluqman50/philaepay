/**
 * Amounts arrive from the API in micro units (1 tUSD8 = 1_000_000).
 * Precision is explicit per screen, copied from the prototype: Home/Statement show 2 decimals
 * (`0.30`, `0.36`, `−0.06`), Bills and Receipt show 3 (`0.200`, `0.050`, `0.040`).
 * Trailing zeros are kept when the reference keeps them.
 */
export function formatAmount(amount: number, decimals = 2): string {
    return (amount / 1_000_000).toFixed(decimals);
}

export function formatSignedAmount(amount: number, decimals = 2): string {
    const sign = amount < 0 ? '−' : '';
    return `${sign}${formatAmount(Math.abs(amount), decimals)}`;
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

export const DEMO_NOW = new Date('2026-12-15T00:00:00Z');

/** The current statement month, in the same shape the API expects. */
export const currentMonth = (): string => {
    const now = new Date();
    return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
};

export function relativeDays(value: string, now = DEMO_NOW): number {
    const target = new Date(value).getTime();
    return Math.max(0, Math.ceil((target - now.getTime()) / 86_400_000));
}

export function relativeTime(value: string): string {
    const date = new Date(value);
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

// deployment smoke: 1796713061
