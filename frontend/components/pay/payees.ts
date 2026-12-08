import type { Payee } from '@/lib/types';

export type PayeeTarget = {
    key: string;
    kind: 'merchant' | 'address';
    name: string;
    sub: string;
    initial: string;
    receipts: boolean;
    merchantId?: number;
    to: string;
    category: number;
    address?: string;
};

export const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;

export const toPayeeTarget = (payee: Payee): PayeeTarget => ({
    key: String(payee.merchantId),
    kind: 'merchant',
    name: payee.name,
    sub: payee.sub,
    initial: payee.initial,
    receipts: payee.registered,
    merchantId: payee.merchantId,
    to: payee.to,
    category: payee.category,
});

/**
 * An address is only payable when it is the payout of a registered merchant.
 * Sending to an unregistered address is not offered: every payment in this
 * wallet carries a receipt, and a blind transfer has none.
 */
export const findPayee = (payees: PayeeTarget[], key: string | null, address: string | null): PayeeTarget | null => {
    if (!key) {
        return null;
    }
    if (key === 'address') {
        if (!address || !ADDRESS_PATTERN.test(address)) {
            return null;
        }
        const match = payees.find((payee) => payee.to.toLowerCase() === address.toLowerCase());
        return match ?? null;
    }
    return payees.find((payee) => payee.key === key) ?? null;
};

export const filterPayees = (payees: PayeeTarget[], query: string): PayeeTarget[] => {
    const value = query.trim().toLowerCase();
    if (!value) {
        return payees;
    }
    return payees.filter(
        (payee) => payee.name.toLowerCase().includes(value) || payee.to.toLowerCase().startsWith(value),
    );
};

export const payeeHref = (payee: PayeeTarget): string =>
    payee.kind === 'address'
        ? `/app/pay/amount?payee=address&addr=${payee.to}`
        : `/app/pay/amount?payee=${payee.key}`;

export const addressHref = (address: string): string => `/app/pay/amount?payee=address&addr=${address}`;
