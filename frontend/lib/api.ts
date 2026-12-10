import type {
    MerchantView,
    Account,
    AcceptSubscriptionInput,
    ActivityItem,
    AgentChatInput,
    AgentReply,
    BillsResponse,
    Bill,
    CreateGrantInput,
    Decision,
    Finding,
    Intent,
    PayBillInput,
    PayBillResult,
    PaymentGrant,
    Receipt,
    Session,
    SessionGrantInput,
    Statement,
    SubscriptionCandidate,
    Payee,
} from './types';
import type { RelayPayment } from './chain';

const API_BASE_ENV = process.env.NEXT_PUBLIC_API_URL;
if (!API_BASE_ENV) {
    throw new Error('NEXT_PUBLIC_API_URL is not set. It is required; there is no fallback.');
}
const API_BASE: string = API_BASE_ENV.replace(/\/$/, '');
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
    let response: Response;
    try {
        response = await fetch(`${API_URL}${path}`, { ...init, headers });
    } catch {
        throw new ApiError('Could not reach the server. Check the connection and try again. Nothing was saved.', 'network', 0);
    }
    if (response.status === 204) {
        return undefined as T;
    }
    const body = await response.json();
    if (!response.ok) {
        // An expired or unknown token is not a page error: the wallet exists on
        // this device, so the only way forward is to unlock it again.
        if (response.status === 401 && token) {
            clearToken();
            if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/app/unlock') && !window.location.pathname.startsWith('/onboarding')) {
                const next = encodeURIComponent(window.location.pathname + window.location.search);
                const locked = window.localStorage.getItem('philaepay.vault');
                window.location.assign(locked ? `/app/unlock?next=${next}` : '/onboarding');
            }
        }
        throw new ApiError(body?.error?.message ?? 'Request failed', body?.error?.code ?? 'error', response.status);
    }
    return body as T;
}

export async function requestNonce(address: string): Promise<{ nonce: string; issuedAt: string }> {
    return request('/public/auth/nonce', { method: 'POST', body: JSON.stringify({ address }) });
}

export async function walletLogin(address: string, nonce: string, signature: string, publicKey: string): Promise<string> {
    const body = await request<{ token: string }>('/public/auth/wallet', {
        method: 'POST',
        body: JSON.stringify({ address, nonce, signature, publicKey }),
    });
    return body.token;
}

export async function deployAccount(input: {
    account: string;
    pkHash: string;
    salt: string;
    timestamp: number;
    signature: string;
    publicKey: string;
}): Promise<{ txHash?: string; alreadyDeployed?: boolean; status: string }> {
    return request('/public/account/deploy', { method: 'POST', body: JSON.stringify(input) });
}

export type AccountStatus = {
    address: string;
    status: 'pending' | 'verified' | 'failed' | 'unknown';
    verifiedAt?: string;
    error?: string;
};

export async function accountExecute(input: {
    target: string;
    value: string;
    data: string;
    nonce: string;
    signature: string;
}): Promise<{ txHash: string; id: number }> {
    return request('/customer/account/execute', { method: 'POST', body: JSON.stringify(input) });
}

export async function getAccountStatus(address: string): Promise<AccountStatus> {
    return request(`/public/account/${address}/status`);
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

/** The registry, for the grant sheet's allowlist. */
export async function getMerchants(): Promise<MerchantView[]> {
    const body = await request<{ merchants: MerchantView[] }>('/customer/merchants');
    return body.merchants;
}

/** The owner's label on one transfer: recurring or one-time. */
export async function labelTransfer(id: number, input: { kind: 'recurring' | 'one_time'; intervalDays?: number }): Promise<void> {
    await request(`/customer/transfers/${id}/label`, { method: 'PUT', body: JSON.stringify(input) });
}

export async function unlabelTransfer(id: number): Promise<void> {
    await request(`/customer/transfers/${id}/label`, { method: 'DELETE' });
}

/** One agent turn: the supervisor's reply and everything it asked the UI to show. */
export async function sendAgentMessage(input: AgentChatInput): Promise<AgentReply> {
    return request('/agent/chat', { method: 'POST', body: JSON.stringify(input) });
}


/** One event from the streaming turn, exactly as the runtime produced it. */
export type AgentStreamEvent =
    | { type: 'phase'; role: string }
    | { type: 'route'; role: string; route: string }
    | { type: 'thinking'; role: string; text: string }
    | { type: 'delta'; role: string; text: string }
    | { type: 'tool'; role: string; tool: string; phase: 'start' | 'end' }
    | { type: 'done'; result: AgentReply }
    | { type: 'error'; error: string };

/**
 * Streams one turn. `onEvent` is called for every frame as it arrives, so the
 * caller can render text while the model writes it and name the role that is
 * working. Resolves with the final reply, which is the same object the blocking
 * endpoint returns.
 */
export async function sendAgentMessageStream(
    input: AgentChatInput,
    onEvent: (event: AgentStreamEvent) => void,
): Promise<AgentReply> {
    const headers = new Headers({ 'Content-Type': 'application/json' });
    const token = getToken();
    if (token) {
        headers.set('Authorization', `Bearer ${token}`);
    }

    let response: Response;
    try {
        response = await fetch(`${API_URL}/agent/chat/stream`, { method: 'POST', headers, body: JSON.stringify(input) });
    } catch {
        throw new ApiError('Could not reach the server. Check the connection and try again. Nothing was saved.', 'network', 0);
    }

    if (!response.ok || !response.body) {
        const body = await response.json().catch(() => null);
        throw new ApiError(body?.error?.message ?? 'The agent could not answer.', body?.error?.code ?? 'agent_failed', response.status);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let result: AgentReply | null = null;

    for (;;) {
        const { value, done } = await reader.read();
        if (done) {
            break;
        }
        buffer += decoder.decode(value, { stream: true });

        let boundary = buffer.indexOf('\n\n');
        while (boundary >= 0) {
            const frame = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            boundary = buffer.indexOf('\n\n');

            const line = frame.split('\n').find((item) => item.startsWith('data: '));
            if (!line) {
                continue;
            }

            const event = JSON.parse(line.slice(6)) as AgentStreamEvent;
            if (event.type === 'done') {
                result = event.result;
            }
            onEvent(event);
        }
    }

    if (!result) {
        throw new ApiError('The agent stream ended without a reply.', 'agent_no_reply', 502);
    }

    return result;
}

/** The deterministic payment path: no model, just the real executor. */
export async function payBill(input: PayBillInput): Promise<PayBillResult> {
    return request('/agent/executor/pay', { method: 'POST', body: JSON.stringify(input) });
}

/** Recurring merchants found in verified receipts. */
export async function detectSubscriptions(windowDays?: number): Promise<SubscriptionCandidate[]> {
    const body = await request<{ candidates: SubscriptionCandidate[] }>('/agent/subscriptions/detect', {
        method: 'POST',
        body: JSON.stringify(windowDays ? { windowDays } : {}),
    });
    return body.candidates ?? [];
}

/** Track a detected subscription. Idempotent per account and merchant. */
export async function acceptSubscription(input: AcceptSubscriptionInput): Promise<Bill> {
    const body = await request<{ bill: Bill }>('/agent/subscriptions/accept', {
        method: 'POST',
        body: JSON.stringify(input),
    });
    return body.bill;
}

export async function listGrants(): Promise<PaymentGrant[]> {
    const body = await request<{ grants: PaymentGrant[] }>('/agent/grants');
    return body.grants ?? [];
}

export async function createGrant(input: CreateGrantInput): Promise<PaymentGrant> {
    const body = await request<{ grant: PaymentGrant }>('/agent/grants', {
        method: 'POST',
        body: JSON.stringify(input),
    });
    return body.grant;
}

export async function revokeGrant(id: number): Promise<void> {
    await request(`/agent/grants/${id}`, { method: 'DELETE' });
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

export async function getReceipt(digest: string): Promise<Receipt> {
    return request(`/customer/receipts/${digest}`);
}




export async function getPayees(): Promise<Payee[]> {
    const body = await request<{ items: Payee[] }>('/customer/payees');
    return body.items;
}

export async function logout(): Promise<void> {
    await request('/public/auth/logout', { method: 'POST' });
}

export async function revokeAgentSession(input: {
    key: string;
    nonce: string;
    deadline: number;
    signature: string;
}): Promise<{ txHash: string }> {
    return request('/agent/session/revoke', { method: 'POST', body: JSON.stringify(input) });
}

/** The owner-signed session grant, relayed by the server as setSessionBySig. */
export async function grantAgentSession(input: SessionGrantInput): Promise<{ txHash: string }> {
    return request('/agent/session/grant', { method: 'POST', body: JSON.stringify(input) });
}

export async function relayPayment(input: RelayPayment): Promise<Receipt> {
    return request('/customer/checkout/relay', { method: 'POST', body: JSON.stringify(input) });
}
