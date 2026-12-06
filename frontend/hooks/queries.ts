'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { mnemonicToAccount } from 'viem/accounts';
import { signMerchantPayment } from '@/lib/chain';
import type { QueryClient } from '@tanstack/react-query';
import {
    claimFaucet,
    createDecision,
    createIntent,
    decide,
    getAccount,
    getActivity,
    getBills,
    getFindings,
    getPayees,
    getReceipt,
    getSession,
    getStatement,
    payBill,
    relayPayment,
    requestEmailCode,
    requestNonce,
    revokeSession,
    walletLogin,
    runAnalyzer,
    sendPayment,
    sendToken,
    setAutopay,
    submitPayment,
    verifyEmailCode,
} from '@/lib/api';
import type { Account, Receipt } from '@/lib/types';

export const queryKeys = {
    account: ['account'] as const,
    activity: (limit: number) => ['activity', limit] as const,
    bills: ['bills'] as const,
    session: ['session'] as const,
    statement: (month: string) => ['statement', month] as const,
    findings: (month: string) => ['findings', month] as const,
    payees: ['payees'] as const,
    receipt: (digest: string) => ['receipt', digest] as const,
    intent: ['intent'] as const,
};

function refreshMoney(queryClient: QueryClient) {
    void queryClient.invalidateQueries({ queryKey: ['account'] });
    void queryClient.invalidateQueries({ queryKey: ['activity'] });
    void queryClient.invalidateQueries({ queryKey: ['bills'] });
    void queryClient.invalidateQueries({ queryKey: ['statement'] });
    void queryClient.invalidateQueries({ queryKey: ['session'] });
    void queryClient.invalidateQueries({ queryKey: ['findings'] });
}

function refreshBills(queryClient: QueryClient) {
    void queryClient.invalidateQueries({ queryKey: ['bills'] });
    void queryClient.invalidateQueries({ queryKey: ['findings'] });
    void queryClient.invalidateQueries({ queryKey: ['session'] });
    void queryClient.invalidateQueries({ queryKey: ['statement'] });
}

export function useAccount() {
    return useQuery({ queryKey: queryKeys.account, queryFn: getAccount });
}

export function useActivity(limit = 20) {
    return useQuery({ queryKey: queryKeys.activity(limit), queryFn: () => getActivity(limit) });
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
        onSuccess: (findings, month) => {
            queryClient.setQueryData(queryKeys.findings(month), findings);
            void queryClient.invalidateQueries({ queryKey: ['bills'] });
        },
    });
}

export function usePayBill() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (billId: string) => payBill(billId),
        onSuccess: (receipt: Receipt) => {
            queryClient.setQueryData(queryKeys.receipt(receipt.digest), receipt);
            refreshMoney(queryClient);
        },
    });
}

export function useIntent(enabled: boolean) {
    return useQuery({
        queryKey: queryKeys.intent,
        queryFn: createIntent,
        enabled,
        staleTime: 0,
        gcTime: 0,
    });
}

export function useSubmitPayment() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: submitPayment,
        onSuccess: (receipt: Receipt) => {
            queryClient.setQueryData(queryKeys.receipt(receipt.digest), receipt);
            void queryClient.invalidateQueries({ queryKey: ['intent'] });
            refreshMoney(queryClient);
        },
    });
}

export function useSendPayment() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: sendPayment,
        onSuccess: (receipt: Receipt) => {
            queryClient.setQueryData(queryKeys.receipt(receipt.digest), receipt);
            refreshMoney(queryClient);
        },
    });
}

export function useSendToken() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ to, amount }: { to: string; amount: number }) => sendToken(to, amount),
        onSuccess: () => refreshMoney(queryClient),
    });
}

export function useClaimFaucet() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: claimFaucet,
        onSuccess: (result) => {
            queryClient.setQueryData<Account>(queryKeys.account, (current) =>
                current ? { ...current, balance: current.balance + result.amount } : current,
            );
            refreshMoney(queryClient);
        },
    });
}

export function useRequestEmailCode() {
    return useMutation({ mutationFn: (email: string) => requestEmailCode(email) });
}

export function useVerifyEmailCode() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ email, code }: { email: string; code: string }) => verifyEmailCode(email, code),
        onSuccess: () => queryClient.removeQueries(),
    });
}

export function useRestoreAccount() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ words, accountIndex, addressIndex }: { words: string[]; accountIndex: number; addressIndex: number }) => {
            const account = mnemonicToAccount(words.join(' '), { accountIndex, addressIndex });
            const { nonce } = await requestNonce(account.address);
            const signature = await account.signMessage({ message: `philaepay:${nonce}` });
            const token = await walletLogin(account.address, nonce, signature);
            return { token, address: account.address };
        },
        onSuccess: () => queryClient.removeQueries(),
    });
}

export function useRevokeSession() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: revokeSession,
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: queryKeys.session });
        },
    });
}

export function useSendSelfPayment() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payment: { merchantId: number; to: string; amount: number; category: number; account: string; password?: string }) => {
            const signed = await signMerchantPayment(payment, payment.password, payment.account);
            return relayPayment(signed);
        },
        onSuccess: (receipt: Receipt) => {
            queryClient.setQueryData(queryKeys.receipt(receipt.digest), receipt);
            refreshMoney(queryClient);
        },
    });
}
