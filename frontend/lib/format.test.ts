import { describe, expect, it } from 'vitest';
import { formatAmount, formatSignedToken, formatToken, formatTokenShort } from './format';

const NBSP = '\u00a0';

describe('formatToken', () => {
    it('renders the table from the plan, never padded', () => {
        expect(formatToken(3_000_000)).toBe(`3${NBSP}tUSD8`);
        expect(formatToken(3_250_000)).toBe(`3.25${NBSP}tUSD8`);
        expect(formatToken(3_000_001)).toBe(`3.000001${NBSP}tUSD8`);
        expect(formatToken(1_234_500_000)).toBe(`1,234.5${NBSP}tUSD8`);
        expect(formatToken(0)).toBe(`0${NBSP}tUSD8`);
    });

    it('never prints three padded zeros for three tokens', () => {
        expect(formatToken(3_000_000)).not.toContain('3.000');
        expect(formatToken(3_000_000).startsWith('3' + NBSP)).toBe(true);
    });

    it('trims every trailing zero but keeps a real fraction', () => {
        expect(formatToken(1_000_000)).toBe(`1${NBSP}tUSD8`);
        expect(formatToken(500_000)).toBe(`0.5${NBSP}tUSD8`);
        expect(formatToken(1_500_000)).toBe(`1.5${NBSP}tUSD8`);
        expect(formatToken(1_010_000)).toBe(`1.01${NBSP}tUSD8`);
        expect(formatToken(10)).toBe(`0.00001${NBSP}tUSD8`);
        expect(formatToken(1)).toBe(`0.000001${NBSP}tUSD8`);
    });

    it('groups thousands', () => {
        expect(formatToken(1_000_000_000_000)).toBe(`1,000,000${NBSP}tUSD8`);
        expect(formatToken(123_456_700_000)).toBe(`123,456.7${NBSP}tUSD8`);
    });

    it('always carries the ticker and accepts another one', () => {
        expect(formatToken(2_000_000, { ticker: 'USDC' })).toBe(`2${NBSP}USDC`);
        expect(formatToken(2_000_000)).toContain('tUSD8');
    });

    it('marks a negative amount with the typographic minus', () => {
        expect(formatToken(-3_000_000)).toBe(`−3${NBSP}tUSD8`);
        expect(formatToken(-3_250_000)).toBe(`−3.25${NBSP}tUSD8`);
    });

    it('rounds fractional micro units to whole micros', () => {
        expect(formatToken(3_000_000.4)).toBe(`3${NBSP}tUSD8`);
        expect(formatToken(2_999_999.6)).toBe(`3${NBSP}tUSD8`);
    });
});

describe('formatTokenShort', () => {
    it('abbreviates above a thousand tokens', () => {
        expect(formatTokenShort(1_500_000_000)).toBe(`1.5k${NBSP}tUSD8`);
        expect(formatTokenShort(2_000_000_000_000)).toBe(`2M${NBSP}tUSD8`);
        expect(formatTokenShort(3_000_000_000_000_000)).toBe(`3B${NBSP}tUSD8`);
    });

    it('falls back to the full form below a thousand tokens', () => {
        expect(formatTokenShort(3_250_000)).toBe(`3.25${NBSP}tUSD8`);
    });
});

describe('formatSignedToken', () => {
    it('signs negatives once', () => {
        expect(formatSignedToken(-3_000_000)).toBe(`−3${NBSP}tUSD8`);
        expect(formatSignedToken(3_250_000)).toBe(`3.25${NBSP}tUSD8`);
    });
});

describe('formatAmount', () => {
    it('delegates to formatToken without the ticker when no decimals are asked for', () => {
        expect(formatAmount(3_000_000)).toBe('3');
        expect(formatAmount(1_234_500_000)).toBe('1,234.5');
    });

    it('keeps a fixed width only when decimals are explicit', () => {
        expect(formatAmount(3_000_000, 3)).toBe('3.000');
        expect(formatAmount(3_250_000, 2)).toBe('3.25');
    });
});
