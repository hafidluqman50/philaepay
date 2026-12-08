'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { english } from 'viem/accounts';
import { generateMnemonic } from '@scure/bip39';
import { Screen } from '@/components/Screen';
import { CREATE_WORDS_KEY } from '@/lib/recovery';

export default function SeedStep() {
    const [revealed, setRevealed] = useState(false);
    const [words, setWords] = useState<string[]>([]);

    useEffect(() => {
        const generated = generateMnemonic(english, 256).split(' ');
        setWords(generated);
        window.sessionStorage.setItem(CREATE_WORDS_KEY, JSON.stringify(generated));
    }, []);

    return (
        <Screen nav={false}>
            <div className="stg flex min-h-screen flex-col gap-14 p-[96px_22px_32px]">
                <div className="font-[600] text-[12px] uppercase leading-[normal] tracking-[.6px] text-red">Step 3 · Your key</div>
                <h1 className="font-[300] text-[30px] leading-[36px] tracking-[-.3px]">Your recovery phrase</h1>
                <p className="text-[14px] leading-[1.5] text-muted">Made on this device and shown once. PhilaePay never sees it. Write it down on paper.</p>

                <div className="relative">
                    <div
                        className={`grid grid-cols-[repeat(3,minmax(0,1fr))] gap-6 transition-[filter] duration-[.4s] ${revealed ? 'blur-[0px]' : 'blur-[6px]'}`}
                    >
                        {words.map((word, index) => (
                            <div key={word} className="rounded-card bg-surface px-[10px] py-[9px] text-[14px] leading-[normal]">
                                <span className="font-mono text-[12px] text-muted">{String(index + 1).padStart(2, '0')}</span> {word}
                            </div>
                        ))}
                    </div>
                    {!revealed ? (
                        <button
                            className="absolute left-1/2 top-1/2 flex min-h-48 -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-8 rounded-button bg-white px-16 font-[600]! text-[14px]! tracking-[.4px] text-canvas transition active:scale-[.97]"
                            onClick={() => setRevealed(true)}
                            type="button"
                        >
                            Tap to reveal
                        </button>
                    ) : null}
                </div>

                <div className="flex-1" />
                <Link
                    aria-disabled={!revealed}
                    className={`flex min-h-48 items-center justify-center gap-8 rounded-button bg-red px-16 font-[600] text-[14px] tracking-[.4px] text-white! transition hover:bg-red-hover active:scale-[.97] ${
                        revealed ? '' : 'pointer-events-none opacity-[.4]!'
                    }`}
                    href="/app/onboarding/quiz"
                >
                    I wrote it down
                </Link>
            </div>
        </Screen>
    );
}
