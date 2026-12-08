'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { sendTransfer, signMerchantPayment } from '@/lib/chain';
import { signMessage } from '@/lib/mldsa';
import { hexToBytes } from '@/lib/mldsa';
import { deployAccount as deployAccountApi } from '@/lib/api';
import type { QueryClient } from '@tanstack/react-query';
import {
    createDecision,
    decide,
    getAccount,
    getAccountStatus,
    getActivity,
    getBills,
    getFindings,
    getPayees,
    getReceipt,
    getSession,
    getStatement,
    relayPayment,
    requestNonce,
    walletLogin,
    runAnalyzer,
    setAutopay,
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
        onSuccess: (findings, month) => {
            queryClient.setQueryData(queryKeys.findings(month), findings);
            void queryClient.invalidateQueries({ queryKey: ['bills'] });
        },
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
