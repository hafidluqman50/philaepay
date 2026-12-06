'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { useVerifyEmailCode } from '@/hooks/queries';
import { setToken } from '@/lib/api';

function CodeForm() {
    const router = useRouter();
    const search = useSearchParams();
    const email = search.get('email') ?? '';
    const verifyCode = useVerifyEmailCode();
    const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
    const [focus, setFocus] = useState<number | null>(0);
    const [error, setError] = useState('');
    const busy = verifyCode.isPending;
    const inputs = useRef<(HTMLInputElement | null)[]>([]);

    useEffect(() => {
        inputs.current[0]?.focus();
    }, []);

    const fill = (value: string) => {
        const next = value.replace(/\D/g, '').slice(0, 6).split('');
        setDigits(Array.from({ length: 6 }, (_, index) => next[index] ?? ''));
    };

    const paste = async () => {
        try {
            const value = await navigator.clipboard.readText();
            fill(value);
        } catch {
            setError('Could not read the clipboard. Type the code from your email.');
        }
    };

    const verify = async () => {
        if (!digits.every((digit) => digit !== '') || busy) {
            return;
        }
        setError('');
        try {
            const token = await verifyCode.mutateAsync({ email, code: digits.join('') });
            setToken(token);
            router.push('/app/onboarding/seed');
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'Could not verify');
        }
    };

    const complete = digits.every((digit) => digit !== '');

    return (
        <div className="stg flex min-h-screen flex-col gap-14 p-[96px_22px_32px]">
            <div className="font-[600] text-[12px] uppercase leading-[normal] tracking-[.6px] text-red">Step 2 · Verify</div>
            <h1 className="font-[300] text-[30px] leading-[36px] tracking-[-.3px]">Enter the 6-digit code</h1>
            <p className="text-[14px] leading-[normal] text-muted">Sent to {email || 'your email'}</p>
            <div className="grid grid-cols-[repeat(6,minmax(0,1fr))] gap-8">
                {digits.map((digit, index) => (
                    <input
                        key={index}
                        ref={(element) => {
                            inputs.current[index] = element;
                        }}
                        aria-label={`Digit ${index + 1}`}
                        inputMode="numeric"
                        maxLength={1}
                        onBlur={() => setFocus(null)}
                        onChange={(event) => {
                            const next = [...digits];
                            next[index] = event.target.value.replace(/\D/g, '').slice(0, 1);
                            setDigits(next);
                            if (next[index] && index < 5) {
                                inputs.current[index + 1]?.focus();
                            }
                        }}
                        onFocus={() => setFocus(index)}
                        className={`h-[56px] w-full rounded-input bg-surface text-center text-[26px]! font-[300]! text-ink outline-none ${
                            digit ? 'shadow-[inset_0_0_0_1px_#666]' : focus === index ? 'shadow-[inset_0_0_0_2px_#da291c]' : ''
                        }`}
                        value={digit}
                    />
                ))}
            </div>
            <button
                className="flex min-h-[36px] items-center justify-center gap-8 self-start rounded-button px-12 font-[400]! text-[14px]! tracking-[.4px] text-ink ring-1 ring-inset ring-outline transition hover:bg-surface active:scale-[.97]"
                onClick={paste}
                type="button"
            >
                Paste code from email
            </button>
            {error ? <div className="text-[12px] text-red-text">{error}</div> : null}
            <div className="flex-1" />
            <Button className={`font-[600]! text-[14px]! ${complete ? '' : 'opacity-[.4]!'}`} onClick={verify} type="button">
                Verify
            </Button>
        </div>
    );
}

export default function CodeStep() {
    return (
        <Screen nav={false}>
            <Suspense fallback={null}>
                <CodeForm />
            </Suspense>
        </Screen>
    );
}
