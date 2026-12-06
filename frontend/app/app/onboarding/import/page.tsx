'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { english, mnemonicToAccount } from 'viem/accounts';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { RESTORE_ACCOUNT_KEY, RESTORE_ADDRESS_KEY, RESTORE_WORDS_KEY } from '@/lib/recovery';

export default function ImportStep() {
    const router = useRouter();
    const [words, setWords] = useState<string[]>(Array.from({ length: 12 }, () => ''));
    const cleaned = words.map((word) => word.trim().toLowerCase());
    const filled = cleaned.filter(Boolean).length;
    const badIndex = cleaned.findIndex((word) => word !== '' && !english.includes(word));
    let valid = false;
    if (filled === 12 && badIndex < 0) {
        try {
            mnemonicToAccount(cleaned.join(' '));
            valid = true;
        } catch {
            valid = false;
        }
    }
    const message = badIndex >= 0
        ? `Word ${badIndex + 1} is not a recovery word. Check the spelling.`
        : filled === 12 && !valid
            ? 'These words do not match an account. Check the order.'
            : `${filled} of 12 words`;

    const update = (index: number, value: string) => {
        const next = [...words];
        const parts = value.trim().split(/\s+/).filter(Boolean);
        if (parts.length > 1) {
            parts.slice(0, 12 - index).forEach((part, offset) => {
                next[index + offset] = part;
            });
        } else {
            next[index] = value;
        }
        setWords(next);
    };

    const paste = async () => {
        let text = '';
        try {
            text = await navigator.clipboard.readText();
        } catch {
            text = '';
        }
        const parts = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
        setWords(parts.length >= 12 ? parts.slice(0, 12) : words);
    };

    const next = () => {
        if (!valid) {
            return;
        }
        window.sessionStorage.setItem(RESTORE_WORDS_KEY, JSON.stringify(cleaned));
        window.sessionStorage.setItem(RESTORE_ACCOUNT_KEY, '0');
        window.sessionStorage.setItem(RESTORE_ADDRESS_KEY, '0');
        router.push('/app/onboarding/restore');
    };

    return (
        <Screen nav={false}>
            <div className="stg flex min-h-screen flex-col gap-14 p-[96px_22px_32px]">
                <div className="font-[600] text-[12px] uppercase leading-[normal] tracking-[.6px] text-red">Restore · Step 1 of 2</div>
                <h1 className="font-[300] text-[30px] leading-[36px] tracking-[-.3px]">Enter your recovery phrase</h1>
                <p className="text-[14px] leading-[1.5] text-muted">The 12 words you wrote down, in order. They stay on this device and are never sent anywhere.</p>
                <div className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-[6px]">
                    {words.map((word, index) => (
                        <label
                            key={index}
                            className={`flex h-[44px] items-center gap-[6px] rounded-input bg-surface px-8 ${
                                badIndex === index ? 'shadow-[inset_0_0_0_2px_#da291c]' : 'shadow-[inset_0_-1px_0_#666]'
                            }`}
                        >
                            <span className="font-mono text-[11px] leading-[normal] text-muted">{String(index + 1).padStart(2, '0')}</span>
                            <input
                                aria-label={`Word ${index + 1}`}
                                autoComplete="off"
                                className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px]! font-[400]! text-ink outline-none"
                                onChange={(event) => update(index, event.target.value)}
                                spellCheck={false}
                                value={word}
                            />
                        </label>
                    ))}
                </div>
                <div className={`text-[13px] leading-[normal] ${badIndex >= 0 || (filled === 12 && !valid) ? 'text-red-text' : 'text-muted'}`}>{message}</div>
                <button
                    className="flex min-h-[40px] items-center justify-center gap-8 rounded-button px-16 font-[600] text-[14px] tracking-[.4px] text-ink ring-1 ring-inset ring-outline transition hover:bg-surface active:scale-[.97]"
                    onClick={paste}
                    type="button"
                >
                    Paste all 12 words
                </button>
                <div className="flex-1" />
                <Button
                    className={`font-[600]! text-[14px]! ${valid ? '' : 'opacity-[.4]!'}`}
                    onClick={next}
                    type="button"
                >
                    Continue
                </Button>
            </div>
        </Screen>
    );
}
