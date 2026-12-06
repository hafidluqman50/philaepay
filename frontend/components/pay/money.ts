export const micros = (value: string): number => {
    if (!value) {
        return 0;
    }
    const [whole, fraction = ''] = value.split('.');
    const scale = (fraction + '000000').slice(0, 6);
    return Number(whole || '0') * 1_000_000 + Number(scale);
};

export const formatMicros = (value: number): string => {
    const amount = Math.round(value) / 1_000_000;
    return Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-6 ? amount.toFixed(2) : amount.toFixed(3);
};
