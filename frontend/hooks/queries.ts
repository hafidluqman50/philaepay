'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { sendTransfer, signMerchantPayment, signSessionGrant, signSessionRevoke } from '@/lib/chain';
import { approvalMessage, hexToBytes, signApprovalPayload, signMessage } from '@/lib/mldsa';
import { deployAccount as deployAccountApi, getMerchants, grantAgentSession, labelTransfer, revokeAgentSession, unlabelTransfer } from '@/lib/api';
import type { QueryClient } from '@tanstack/react-query';
import {
    acceptSubscription,
    createDecision,
    createGrant,
    decide,
    detectSubscriptions,
    getAccount,
    getAccountStatus,
    getActivity,
    getBills,
    getFindings,
    getPayees,
    getReceipt,
    getSession,
    getStatement,
    listGrants,
    payBill,
    relayPayment,
    requestNonce,
    revokeGrant,
    runAnalyzer,
    sendAgentMessage,
    setAutopay,
    walletLogin,
} from '@/lib/api';
import type {
    AcceptSubscriptionInput,
    Account,
    AgentChatInput,
    CreateGrantInput,
    GrantLimits,
    OwnerApproval,
    Receipt,
} from '@/lib/types';
import { getWalletSession } from '@/lib/wallet';

export const queryKeys = {
    account: ['account'] as const,
    activity: (limit: number) => ['activity', limit] as const,
    bills: ['bills'] as const,
    session: ['session'] as const,
    statement: (month: string) => ['statement', month] as const,
    findings: (month: string) => ['findings', month] as const,
    payees: ['payees'] as const,
    receipt: (digest: string) => ['receipt', digest] as const,
    grants: ['grants'] as const,
};

function refreshMoney(queryClient: QueryClient) {
    void queryClient.invalidateQueries({ queryKey: ['account'] });
    void queryClient.invalidateQueries({ queryKey: ['activity'] });
    void queryClient.invalidateQueries({ queryKey: ['bills'] });
    void queryClient.invalidateQueries({ queryKey: ['statement'] });
    void queryClient.invalidateQueries({ queryKey: ['session'] });
    void queryClient.invalidateQueries({ queryKey: ['findings'] });
    void queryClient.invalidateQueries({ queryKey: ['grants'] });
}

function refreshBills(queryClient: QueryClient) {
    void queryClient.invalidateQueries({ queryKey: ['bills'] });
    void queryClient.invalidateQueries({ queryKey: ['findings'] });
    void queryClient.invalidateQueries({ queryKey: ['session'] });
    void queryClient.invalidateQueries({ queryKey: ['statement'] });
    void queryClient.invalidateQueries({ queryKey: ['grants'] });
}

/**
 * The owner signs an approval on this device with the key that owns the account.
 * The server verifies it against the on-chain PK_HASH and consumes the nonce, so
 * a replay refuses. Nothing here decides consent: it only produces the object
 * ExecutorService.Authorize checks (0007 §5.10).
 */
async function signOwnerApproval(input: { billId: string; amount: number; expiresAt?: Date }): Promise<OwnerApproval> {
    const session = getWalletSession();
    if (!session) {
        throw new Error('Unlock the wallet first.');
    }

    const expiresAt = input.expiresAt ?? new Date(Date.now() + 10 * 60 * 1000);
    const expiresAtUnix = Math.floor(expiresAt.getTime() / 1000);
    const { nonce } = await requestNonce(session.address);
    const message = approvalMessage(session.address, input.billId, input.amount, expiresAtUnix, nonce);
    const signature = signApprovalPayload(
        { publicKey: hexToBytes(session.publicKey), secretKey: hexToBytes(session.secretKey) },
        message,
    );

    return {
        account: session.address,
        billId: input.billId,
        amount: input.amount,
        nonce,
        expiresAt: expiresAt.toISOString(),
        signature,
    };
}

export function useAccount() {
    return useQuery({ queryKey: queryKeys.account, queryFn: getAccount });
}

export function useActivity(limit = 20) {
    return useQuery({ queryKey: queryKeys.activity(limit), queryFn: () => getActivity(limit) });
}

export function useAccountStatus(address: string) {
    return useQuery({
        queryKey: ['accountStatus', address],
        queryFn: () => getAccountStatus(address),
        enabled: Boolean(address),
        // the backend verifies in the background, so poll until it settles
        refetchInterval: (query) => (query.state.data?.status === 'pending' ? 4000 : false),
        staleTime: 0,
    });
}

export function useBills() {
    return useQuery({ queryKey: queryKeys.bills, queryFn: getBills });
}

export function useSession() {
    return useQuery({ queryKey: queryKeys.session, queryFn: getSession });
}

export function useStatement(month: string) {
    return useQuery({ queryKey: queryKeys.statement(month), queryFn: () => getStatement(month), enabled: Boolean(month) });
}

export function useFindings(month: string) {
    return useQuery({ queryKey: queryKeys.findings(month), queryFn: () => getFindings(month), enabled: Boolean(month) });
}

export function usePayees() {
    return useQuery({ queryKey: queryKeys.payees, queryFn: getPayees });
}

export function useReceipt(digest: string) {
    return useQuery({ queryKey: queryKeys.receipt(digest), queryFn: () => getReceipt(digest), enabled: Boolean(digest) });
}

export function useSetAutopay() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ billId, enabled }: { billId: string; enabled: boolean }) => setAutopay(billId, enabled),
        onSuccess: () => refreshBills(queryClient),
    });
}

export function useCreateDecision() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ billId, action }: { billId: string; action: 'stop' | 'keep' }) => createDecision(billId, action),
        onSuccess: () => refreshBills(queryClient),
    });
}

export function useDecide() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ decisionId, action }: { decisionId: number; action: 'stop' | 'keep' | 'approve' }) => decide(decisionId, action),
        onSuccess: () => refreshBills(queryClient),
    });
}

export function useRunAnalyzer() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (month: string) => runAnalyzer(month),
        // Findings come from the same endpoint that writes them, so the cache is
        // invalidated rather than patched with a client-side answer (0007 §5.15).
        onSuccess: () => refreshBills(queryClient),
    });
}

/** One agent turn. Everything the reply shows came from POST /agent/chat. */
export function useAgentChat() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (input: AgentChatInput) => sendAgentMessage(input),
        onSuccess: () => refreshMoney(queryClient),
    });
}

/** The deterministic payment path: the owner signs, the executor pays. */
export function usePayBill() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (input: { billId: string; amount: number; decisionId?: number }) => {
            const approval = await signOwnerApproval({ billId: input.billId, amount: input.amount });
            return payBill({ billId: input.billId, amount: input.amount, decisionId: input.decisionId, approval });
        },
        onSuccess: () => refreshMoney(queryClient),
    });
}

export function useDetectSubscriptions() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (windowDays?: number) => detectSubscriptions(windowDays),
        onSuccess: () => refreshMoney(queryClient),
    });
}

/**
 * Track a detected subscription. Invalidating both bills and findings is what
 * makes the new row appear without a reload (0007 §3.7).
 */
export function useAcceptSubscription() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (input: AcceptSubscriptionInput) => acceptSubscription(input),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['bills'] });
            void queryClient.invalidateQueries({ queryKey: ['findings'] });
        },
    });
}

export function useGrants() {
    return useQuery({ queryKey: queryKeys.grants, queryFn: listGrants });
}

/** A standing authorization, created only with an owner-signed approval. */
export function useCreateGrant() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (input: { billId: string; cap: number; expiresAt: Date }) => {
            const approval = await signOwnerApproval({
                billId: input.billId,
                amount: input.cap,
                expiresAt: input.expiresAt,
            });
            const body: CreateGrantInput = {
                billId: input.billId,
                cap: input.cap,
                expiresAt: input.expiresAt.toISOString(),
                approval,
            };
            return createGrant(body);
        },
        onSuccess: () => refreshBills(queryClient),
    });
}

export function useRevokeGrant() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (id: number) => revokeGrant(id),
        onSuccess: () => refreshBills(queryClient),
    });
}

export function useWalletLogin() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (wallet: { secretKey: string; publicKey: string; pkHash: string; address: string }) => {
            const { nonce } = await requestNonce(wallet.address);
            const signature = signMessage(
                { publicKey: hexToBytes(wallet.publicKey), secretKey: hexToBytes(wallet.secretKey) },
                `philaepay:${nonce}`,
            );
            const token = await walletLogin(wallet.address, nonce, signature, wallet.publicKey);
            return { token, address: wallet.address };
        },
        onSuccess: () => queryClient.removeQueries(),
    });
}

export function useDeployAccount() {
    return useMutation({
        mutationFn: (input: { account: string; pkHash: string; salt: string; timestamp: number; signature: string; publicKey: string }) => deployAccountApi(input),
    });
}

export function useSendTransfer() {
    return useMutation({
        mutationFn: ({ to, amount }: { to: string; amount: number }) => sendTransfer(to, amount),
    });
}

export function useMerchants() {
    return useQuery({ queryKey: ['merchants'], queryFn: getMerchants });
}

export function useLabelTransfer() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ id, kind, intervalDays }: { id: number; kind: 'recurring' | 'one_time'; intervalDays?: number }) =>
            labelTransfer(id, { kind, intervalDays }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['activity'] });
            void queryClient.invalidateQueries({ queryKey: ['bills'] });
        },
    });
}

export function useUnlabelTransfer() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (id: number) => unlabelTransfer(id),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['activity'] });
            void queryClient.invalidateQueries({ queryKey: ['bills'] });
        },
    });
}

export function useRevokeAgentSession() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (key: string) => signSessionRevoke(key).then((signed) => revokeAgentSession(signed)),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: queryKeys.session });
        },
    });
}

/**
 * The owner grants the agent a session: the device signs the grant the sheet
 * showed, the server relays setSessionBySig. The session query is invalidated so
 * the card stops saying "No session" without a reload (0010 §3.2).
 */
export function useGrantAgentSession() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ limits, key }: { limits: GrantLimits; key: string }) =>
            signSessionGrant(limits, key).then((signed) => grantAgentSession(signed)),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: queryKeys.session });
        },
    });
}

export function useSendSelfPayment() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payment: { merchantId: number; to: string; amount: number; category: number }) => {
            const signed = await signMerchantPayment(payment);
            return relayPayment(signed);
        },
        onSuccess: (receipt: Receipt) => {
            queryClient.setQueryData(queryKeys.receipt(receipt.digest), receipt);
            refreshMoney(queryClient);
        },
    });
}
