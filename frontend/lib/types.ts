export type Account = { address: string; balance: number };

export type ActivityItem = {
    kind: 'in' | 'out' | 'topup';
    counterparty: string;
    amount: number;
    time: string;
    to?: string;
    merchantId?: number;
    digest?: string;
    status?: 'verified' | 'unverified' | 'invalid' | 'no_receipt';
};

export type StatementCategory = { name: string; count: number; amount: number };

export type Statement = {
    month: string;
    in: number;
    out: number;
    net: number;
    categories: StatementCategory[];
    paidBy: { you: number; agent: number };
    headline: string;
};

export type Bill = {
    id: string;
    merchantId: number;
    name: string;
    amount: number;
    nextDue: string;
    autopay: boolean;
    category: number;
    status: string;
    lastUsedAt: string | null;
};

export type BillsResponse = {
    bills: Bill[];
    summary: { perMonth: number; nextSeven: number };
};

export type Session = {
    active: boolean;
    perPaymentCap: number;
    dailyCap: number;
    totalCap: number;
    spentTotal: number;
    expiresAt: string;
    sessionKey: string;
    merchants: string[];
};

export type Finding = {
    kind: string;
    merchantId: number;
    question: string;
    decisionId: number;
    actions: string[];
};

export type Decision = {
    id: number;
    kind: string;
    merchantId: number;
    question: string;
    action: number;
    hash: string;
    status: string;
};

export type Receipt = {
    digest: string;
    txHash: string;
    blockTime: string;
    account: string;
    signer: string;
    merchantId: number;
    to: string;
    amount: number;
    category: number;
    issuedAt: string;
    status: 'verified' | 'unverified' | 'invalid';
    kind?: 'payment' | 'transfer';
};

export type Intent = {
    merchantId: number;
    to: string;
    amount: number;
    category: number;
    itemsHash: string;
    issuedAt: string;
    digest: string;
    merchantReceipt: string;
};

export type Payee = {
    merchantId: number;
    name: string;
    sub: string;
    to: string;
    amount: number;
    category: number;
    initial: string;
    registered: boolean;
};
