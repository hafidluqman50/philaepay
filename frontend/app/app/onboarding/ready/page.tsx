'use client';

import Link from 'next/link';
import { Screen } from '@/components/Screen';
import { useAccount } from '@/hooks/queries';
import { shortAddress } from '@/lib/format';

export default function Ready() {
    const account = useAccount();
    const address = account.data ? shortAddress(account.data.address) : '—';

    return (
        <Screen nav={false}>
            <div className="flex min-h-screen flex-col p-[28px_22px_32px]">
                <div className="flex flex-1 flex-col items-center justify-center gap-14 text-center">
                    <div className="pop flex h-[72px] w-[72px] items-center justify-center rounded-pill bg-green text-[32px] text-white">✓</div>
                    <h1 className="font-[300] text-[30px] leading-[36px] tracking-[-.3px]">Your account is ready</h1>
                    <div className="rounded-button bg-surface px-12 py-8 font-mono text-[14px]">{address}</div>
                    <p className="max-w-[300px] font-[400] text-[14px] leading-[1.5] text-muted">This address is your account number. Share it to get paid, or add test money from Receive.</p>
                </div>
                <Link className="flex min-h-48 w-full items-center justify-center rounded-button bg-red px-16 font-[600] text-[14px] tracking-[.4px] text-white" href="/app/home">
                    Open PhilaePay
                </Link>
            </div>
        </Screen>
    );
}
