import { formatToken } from '@/lib/format';

export const micros = (value: string): number => {
    if (!value) {
        return 0;
    }
    const [whole, fraction = ''] = value.split('.');
    const scale = (fraction + '000000').slice(0, 6);
    return Number(whole || '0') * 1_000_000 + Number(scale);
};

/**
 * The keypad amount as text: the same rounding rule as every other amount in
 * the app, through `formatToken`, without the ticker because the keypad prints
 * the unit in its own span. Nothing here pads to a fixed number of decimals.
 */
export const formatMicros = (value: number): string => formatToken(value, { ticker: '' });
