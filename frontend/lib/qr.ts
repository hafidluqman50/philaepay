import { ADDRESS_PATTERN } from '@/components/pay/payees';

export type PaymentQr = {
    address: string;
    amount?: string;
    merchantId?: number;
};

const CHAIN_ID = '44005';

function amount(value: string | null): string | undefined {
    if (!value) {
        return undefined;
    }
    const trimmed = value.trim();
    if (!/^\d+(\.\d{1,6})?$/.test(trimmed) || Number(trimmed) <= 0) {
        return undefined;
    }
    const [whole, fraction] = trimmed.split('.');
    if (!fraction) {
        return trimmed;
    }
    const normalized = fraction.replace(/0+$/, '');
    return normalized ? `${whole}.${normalized}` : whole;
}

function baseUnits(value: string | null): string | undefined {
    if (!value || !/^\d+$/.test(value)) {
        return undefined;
    }
    const padded = value.padStart(7, '0');
    const whole = padded.slice(0, -6).replace(/^0+/, '') || '0';
    const fraction = padded.slice(-6).replace(/0+$/, '');
    return fraction ? `${whole}.${fraction}` : whole;
}

function merchantId(value: string | null): number | undefined {
    if (!value || !/^\d+$/.test(value)) {
        return undefined;
    }
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function fromQuery(query: string): PaymentQr | null {
    const params = new URLSearchParams(query);
    const address = params.get('address') ?? params.get('to');
    if (!address || !ADDRESS_PATTERN.test(address)) {
        return null;
    }
    return {
        address,
        amount: amount(params.get('amount')) ?? baseUnits(params.get('uint256')),
        merchantId: merchantId(params.get('merchantId') ?? params.get('merchant')),
    };
}

export function parsePaymentQr(raw: string): PaymentQr | null {
    const value = raw.trim();
    if (ADDRESS_PATTERN.test(value)) {
        return { address: value };
    }

    if (value.toLowerCase().startsWith('ethereum:')) {
        const body = value.slice(9);
        const [targetPart, query = ''] = body.split('?');
        const match = targetPart.match(/^([^@/]+)(?:@([^/]+))?(\/.*)?$/);
        if (!match) {
            return null;
        }
        const target = match[1];
        const chain = match[2];
        const path = (match[3] ?? '').split('/').filter(Boolean);
        if (chain && chain !== CHAIN_ID) {
            return null;
        }
        const address = target.replace(/^pay-/, '');
        const params = new URLSearchParams(query);
        if (!ADDRESS_PATTERN.test(address)) {
            return null;
        }
        if (path[0] === 'transfer') {
            const recipient = params.get('address');
            if (!recipient || !ADDRESS_PATTERN.test(recipient)) {
                return null;
            }
            return {
                address: recipient,
                amount: baseUnits(params.get('uint256')) ?? amount(params.get('amount')),
                merchantId: merchantId(params.get('merchantId') ?? params.get('merchant')),
            };
        }
        return {
            address,
            amount: amount(params.get('amount')),
            merchantId: merchantId(params.get('merchantId') ?? params.get('merchant')),
        };
    }

    if (value.toLowerCase().startsWith('philaepay:')) {
        const body = value.slice(10).replace(/^\/+/, '');
        const query = body.includes('?') ? body.slice(body.indexOf('?') + 1) : '';
        return fromQuery(query);
    }

    if (value.startsWith('{')) {
        try {
            const parsed = JSON.parse(value) as { address?: unknown; to?: unknown; amount?: unknown; merchantId?: unknown };
            const address = typeof parsed.address === 'string' ? parsed.address : typeof parsed.to === 'string' ? parsed.to : '';
            if (!ADDRESS_PATTERN.test(address)) {
                return null;
            }
            return {
                address,
                amount: typeof parsed.amount === 'string' || typeof parsed.amount === 'number' ? amount(String(parsed.amount)) : undefined,
                merchantId: typeof parsed.merchantId === 'number' && Number.isSafeInteger(parsed.merchantId) ? parsed.merchantId : undefined,
            };
        } catch {
            return null;
        }
    }

    return null;
}
