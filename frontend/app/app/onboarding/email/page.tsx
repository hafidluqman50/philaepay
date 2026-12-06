'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { useRequestEmailCode } from '@/hooks/queries';

export default function EmailStep() {
    const router = useRouter();
    const requestCode = useRequestEmailCode();
    const [email, setEmail] = useState('');
    const [error, setError] = useState('');
    const busy = requestCode.isPending;

    const send = async () => {
        if (busy) {
            return;
        }
        setError('');
        try {
            await requestCode.mutateAsync(email);
            router.push(`/app/onboarding/code?email=${encodeURIComponent(email)}`);
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'Could not send the code');
        }
    };

    return (
        <Screen nav={false}>
            <div className="stg flex min-h-screen flex-col gap-14 p-[96px_22px_32px]">
                <div className="font-[600] text-[12px] uppercase leading-[normal] tracking-[.6px] text-red">Step 1 · Sign in</div>
                <h1 className="font-[300] text-[30px] leading-[36px] tracking-[-.3px]">What&apos;s your email?</h1>
                <p className="text-[14px] leading-[1.5] text-muted">Email is how we find your account and send reminders. It never holds your money or your key.</p>
                <label className="flex flex-col gap-[6px] text-[12px] leading-[normal] text-muted">
                    Email
                    <input
                        autoComplete="email"
                        className="h-48 w-full rounded-input bg-surface px-14 text-[16px]! font-[400]! text-ink shadow-[inset_0_-1px_0_#666] outline-none transition-shadow focus:shadow-[inset_0_0_0_2px_#da291c]"
                        onChange={(event) => setEmail(event.target.value)}
                        type="email"
                        value={email}
                    />
                </label>
                {error ? <div className="text-[12px] text-red-text">{error}</div> : null}
                <div className="flex-1" />
                <Button className="text-[14px]! font-[600]!" onClick={send} type="button">
                    Send code
                </Button>
            </div>
        </Screen>
    );
}
