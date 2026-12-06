import type {
    Account,
    ActivityItem,
    BillsResponse,
    Bill,
    Decision,
    Finding,
    Intent,
    Receipt,
    Session,
    Statement,
    Payee,
} from './types';
import type { RelayPayment } from './chain';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080').replace(/\/$/, '');
const API_URL = `${API_BASE}/api/v1`;
const TOKEN_KEY = 'philaepay.token';

export class ApiError extends Error {
    readonly code: string;
    readonly status: number;

    constructor(message: string, code: string, status: number) {
        super(message);
        this.code = code;
        this.status = status;
    }
}

export function getToken(): string {
    if (typeof window === 'undefined') {
        return '';
    }
    return window.localStorage.getItem(TOKEN_KEY) ?? '';
}

export function setToken(token: string): void {
    window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
    window.localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set('Content-Type', 'application/json');
    const token = getToken();
    if (token) {
        headers.set('Authorization', `Bearer ${token}`);
    }
    const response = await fetch(`${API_URL}${path}`, { ...init, headers });
    if (response.status === 204) {
        return undefined as T;
    }
    const body = await response.json();
    if (!response.ok) {
        throw new ApiError(body?.error?.message ?? 'Request failed', body?.error?.code ?? 'error', response.status);
    }
    return body as T;
}

export async function requestEmailCode(email: string): Promise<void> {
    await request<void>('/public/onboarding/email/code', { method: 'POST', body: JSON.stringify({ email }) });
}

export async function verifyEmailCode(email: string, code: string): Promise<string> {
    const body = await request<{ token: string }>('/public/onboarding/email/verify', {
        method: 'POST',
        body: JSON.stringify({ email, code }),
    });
    return body.token;
}

export async function bindAddress(email: string, address: string): Promise<void> {
    await request('/public/onboarding/bind', { method: 'POST', body: JSON.stringify({ email, address }) });
}

export async function requestNonce(address: string): Promise<{ nonce: string; issuedAt: string }> {
    return request('/public/auth/nonce', { method: 'POST', body: JSON.stringify({ address }) });
}

export async function walletLogin(address: string, nonce: string, signature: string): Promise<string> {
    const body = await request<{ token: string }>('/public/auth/wallet', {
        method: 'POST',
        body: JSON.stringify({ address, nonce, signature }),
    });
    return body.token;
}


export async function getAccount(): Promise<Account> {
    return request('/customer/account');
}

export async function getActivity(limit = 20): Promise<ActivityItem[]> {
    const body = await request<{ items: ActivityItem[] }>(`/customer/activity?limit=${limit}`);
    return body.items;
}

export async function getStatement(month: string): Promise<Statement> {
    return request(`/customer/statement?month=${month}`);
}

export async function getBills(): Promise<BillsResponse> {
    return request('/customer/bills');
}

export async function setAutopay(billId: string, enabled: boolean): Promise<void> {
    await request(`/customer/bills/${billId}/autopay`, { method: 'POST', body: JSON.stringify({ enabled }) });
}

export async function getSession(): Promise<Session> {
    return request('/agent/session');
}

export async function runAnalyzer(month: string): Promise<Finding[]> {
    const body = await request<{ findings: Finding[] }>('/agent/analyzer/run', {
        method: 'POST',
        body: JSON.stringify({ month }),
    });
    return body.findings;
}

export async function getFindings(month: string): Promise<Finding[]> {
    const body = await request<{ findings: Finding[] }>(`/agent/analyzer/findings?month=${month}`);
    return body.findings;
}

export async function createDecision(billId: string, action: 'stop' | 'keep'): Promise<Decision> {
    return request('/agent/decisions', { method: 'POST', body: JSON.stringify({ billId, action }) });
}

export async function decide(decisionId: number, action: 'stop' | 'keep' | 'approve'): Promise<Decision> {
    return request(`/agent/decisions/${decisionId}`, { method: 'POST', body: JSON.stringify({ action }) });
}

export async function payBill(billId: string): Promise<Receipt> {
    return request('/agent/executor/pay', { method: 'POST', body: JSON.stringify({ billId }) });
}

export async function getReceipt(digest: string): Promise<Receipt> {
    return request(`/customer/receipts/${digest}`);
}

export async function createIntent(): Promise<Intent> {
    return request('/customer/checkout/intent', { method: 'POST' });
}

export async function submitPayment(input: {
    merchantId: number;
    to: string;
    amount: number;
    category: number;
    digest: string;
}): Promise<Receipt> {
    return request('/customer/checkout/submit', { method: 'POST', body: JSON.stringify(input) });
}

export async function sendPayment(input: {
    merchantId: number;
    to: string;
    amount: number;
    category: number;
}): Promise<Receipt> {
    if (input.merchantId === 1) {
        const intent = await createIntent();
        return submitPayment({
            merchantId: intent.merchantId,
            to: intent.to,
            amount: input.amount > 0 ? input.amount : intent.amount,
            category: intent.category,
            digest: intent.digest,
        });
    }
    return submitPayment({
        merchantId: input.merchantId,
        to: input.to,
        amount: input.amount,
        category: input.category,
        digest: '',
    });
}

export async function claimFaucet(): Promise<{ txHash: string; amount: number }> {
    return request('/customer/onboarding/faucet', { method: 'POST' });
}


export async function sendToken(to: string, amount: number): Promise<{ txHash: string }> {
    return request('/customer/checkout/send', { method: 'POST', body: JSON.stringify({ to, amount }) });
}

export async function getPayees(): Promise<Payee[]> {
    const body = await request<{ items: Payee[] }>('/customer/payees');
    return body.items;
}

export async function revokeSession(): Promise<{ txHash: string }> {
    return request('/agent/session/revoke', { method: 'POST' });
}

export async function logout(): Promise<void> {
    await request('/public/auth/logout', { method: 'POST' });
}

export async function relayPayment(input: RelayPayment): Promise<Receipt> {
    return request('/customer/checkout/relay', { method: 'POST', body: JSON.stringify(input) });
}
