'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function WalletStep() {
    const router = useRouter();

    useEffect(() => {
        router.replace('/app/onboarding/import');
    }, [router]);

    return null;
}
