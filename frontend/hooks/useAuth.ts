'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { clearToken, getToken, logout } from '@/lib/api';
import { hasVault, VAULT_KEY } from '@/lib/vault';
import { clearWalletSession } from '@/lib/wallet';

export function useAuthGuard() {
    const router = useRouter();
    const [ready, setReady] = useState(true);

    useEffect(() => {
        if (!getToken()) {
            router.replace('/app/welcome');
            return;
        }
        setReady(true);
    }, [router]);

    return ready;
}

export function useLogout() {
    const router = useRouter();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: logout,
        onSettled: () => {
            clearToken();
            clearWalletSession();
            for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
                const key = window.localStorage.key(index);
                if (key?.startsWith('philaepay.') && key !== VAULT_KEY) {
                    window.localStorage.removeItem(key);
                }
            }
            for (let index = window.sessionStorage.length - 1; index >= 0; index -= 1) {
                const key = window.sessionStorage.key(index);
                if (key?.startsWith('philaepay.') && key !== VAULT_KEY) {
                    window.sessionStorage.removeItem(key);
                }
            }
            queryClient.clear();
            router.replace(hasVault() ? '/app/unlock' : '/app/welcome');
        },
    });
}
