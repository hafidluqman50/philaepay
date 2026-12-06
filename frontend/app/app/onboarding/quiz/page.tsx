'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { english } from 'viem/accounts';
import { Screen } from '@/components/Screen';
import { CREATE_WORDS_KEY } from '@/lib/recovery';

export default function QuizStep() {
    const router = useRouter();
    const [words, setWords] = useState<string[] | null>(null);
    const [picked, setPicked] = useState<(string | null)[]>([null, null, null]);

    useEffect(() => {
        const raw = window.sessionStorage.getItem(CREATE_WORDS_KEY);
        if (!raw) {
            router.replace('/app/onboarding/seed');
            return;
        }
        try {
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed) || parsed.length !== 12 || !parsed.every((word) => typeof word === 'string')) {
                router.replace('/app/onboarding/seed');
                return;
            }
            setWords(parsed as string[]);
        } catch {
            router.replace('/app/onboarding/seed');
        }
    }, [router]);

    const questions = useMemo(() => {
        if (!words) {
            return [];
        }
        return [3, 7, 11].map((index) => {
            const correct = words[index - 1];
            const decoys = english.filter((word) => word !== correct);
            const start = (index * 31 + correct.length) % decoys.length;
            const choices = [correct, decoys[start], decoys[(start + 1) % decoys.length]];
            return { index, choices: choices.sort((left, right) => left.localeCompare(right)) };
        });
    }, [words]);

    const allRight = questions.length > 0 && questions.every((question, questionIndex) => picked[questionIndex] === words?.[question.index - 1]);
    const anyWrong = questions.some((question, questionIndex) => picked[questionIndex] !== null && picked[questionIndex] !== words?.[question.index - 1]);
    const message = allRight ? 'All three are right.' : anyWrong ? 'One word is wrong. Check your paper.' : 'Choose one word for each number.';
    const messageColor = allRight ? 'text-green-text' : anyWrong ? 'text-red-text' : 'text-muted';

    if (!words) {
        return null;
    }

    return (
        <Screen nav={false}>
            <div className="stg flex min-h-screen flex-col gap-16 p-[96px_22px_32px]">
                <div className="font-[600] text-[12px] uppercase leading-[normal] tracking-[.6px] text-red">Step 4 · Check</div>
                <h1 className="font-[300] text-[30px] leading-[36px] tracking-[-.3px]">Pick the right words</h1>

                {questions.map((question, questionIndex) => (
                    <div key={question.index} className="flex flex-col gap-8">
                        <div className="text-[14px] leading-[normal] text-muted">Word #{question.index}</div>
                        <div className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-8">
                            {question.choices.map((choice) => {
                                const selected = picked[questionIndex] === choice;
                                const correct = selected && choice === words[question.index - 1];
                                const wrong = selected && choice !== words[question.index - 1];
                                return (
                                    <button
                                        key={choice}
                                        className={`min-h-[44px] rounded-input text-[15px]! font-[400]! transition-[background-color,color,transform] active:scale-[.96] ${
                                            correct ? 'bg-green text-white' : wrong ? 'bg-red text-white' : 'bg-surface text-ink'
                                        }`}
                                        onClick={() => {
                                            const next = [...picked];
                                            next[questionIndex] = choice;
                                            setPicked(next);
                                        }}
                                        type="button"
                                    >
                                        {choice}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                ))}

                <div className={`text-[13px] leading-[normal] ${messageColor}`}>{message}</div>

                <div className="flex-1" />
                <Link
                    aria-disabled={!allRight}
                    className={`flex min-h-48 items-center justify-center gap-8 rounded-button bg-red px-16 font-[600] text-[14px] tracking-[.4px] text-white! transition hover:bg-red-hover active:scale-[.97] ${
                        allRight ? '' : 'pointer-events-none opacity-[.4]!'
                    }`}
                    href="/app/onboarding/password"
                >
                    Continue
                </Link>
            </div>
        </Screen>
    );
}
