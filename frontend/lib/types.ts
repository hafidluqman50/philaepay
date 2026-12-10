export type Account = { address: string; balance: number };

export type ActivityItem = {
    id: number;
    labelKind?: 'recurring' | 'one_time';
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
    intervalDays: number;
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
    agentKeyHash: string;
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
    severity?: string;
    numbers?: string[];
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

/**
 * The agent's shapes. Every field is filled by the backend: the cards carry the
 * checks, rows, caps and receipts the server computed, so a component never
 * recomputes a limit or a number (0007 §5.14).
 */
export type AgentCheck = { label: string; value: string; passed: boolean };

export type AgentCard = {
    kind: 'evidence' | 'list' | 'approval' | 'refuse' | 'payment';
    billId?: string;
    checks?: AgentCheck[];
    rows?: { name: string; who: string; amount: number }[];
    count?: number;
    total?: number;
    cap?: number;
    amount?: number;
    reason?: string;
    receipt?: Receipt;
};

export type AgentReply = {
    reply: string;
    questions: string[];
    cards: AgentCard[];
    findings: Finding[];
    payment?: PayBillResult;
    refusal?: string;
};

export type AgentChatInput = { message: string; history: { from: 'me' | 'agent'; text: string }[] };

/** The object the owner's device produces by signing one message (0007 §5.10). */
export type OwnerApproval = {
    account: string;
    billId: string;
    amount: number;
    nonce: string;
    expiresAt: string;
    signature: string;
};

export type PayBillInput = { billId: string; amount?: number; decisionId?: number; approval: OwnerApproval };

export type PayBillResult = { receipt: Receipt; txHash: string };

/** One recurring merchant found in verified receipts (0007 §5.8). */
export type SubscriptionCandidate = {
    merchantId: number;
    billId?: string;
    name: string;
    amount: number;
    intervalDays: number;
    occurrences: number;
    lastPaidAt: string;
    nextDue: string;
    existing: boolean;
    receipts: string[];
};

export type AcceptSubscriptionInput = {
    merchantId: number;
    amount: number;
    intervalDays: number;
    nextDue: string;
    name?: string;
    category?: number;
};

/** The only standing authorization in the system (0007 §5.10.1). */
export type PaymentGrant = {
    id: number;
    account: string;
    billId: string;
    cap: number;
    expiresAt: string;
    createdAt: string;
    revokedAt?: string | null;
};

export type CreateGrantInput = { billId: string; cap: number; expiresAt: string; approval: OwnerApproval };

/** The caps the owner types in the grant sheet, in tUSD8 micros (0010 §6). */
export type GrantLimits = {
    perPaymentCap: number;
    dailyCap: number;
    totalCap: number;
    categoryMask: number;
    expiresAt: string;
    merchantIds: number[];
};

/**
 * The grant `setSessionBySig` takes, after the device signed it. Every field is
 * part of the signed digest, so the server relays exactly what was shown.
 */
export type SessionGrantInput = {
    key: string;
    agentId: string;
    perPaymentCap: number;
    dailyCap: number;
    totalCap: number;
    categoryMask: number;
    expiresAt: number;
    nonce: string;
    deadline: number;
    merchantIds: number[];
    signature: string;
};

export type MerchantView = {
    merchantId: number;
    name: string;
    payout: string;
    category: number;
    active: boolean;
};
