'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/Button';
import { PasswordRules } from '@/components/PasswordRules';
import { Screen } from '@/components/Screen';
import { createWallet, type CreatePhase } from '@/lib/onboard';
import { SubmitError, SubmitState } from '@/components/state/SubmitState';
import { DEFAULT_ID } from '@/lib/derivation';
import { passwordResult } from '@/lib/password';
import { CREATE_WORDS_KEY } from '@/lib/recovery';

const PHASES = [
    { key: 'deriving', label: 'Deriving your key from the phrase…' },
    { key: 'deploying', label: 'Creating your account on Aevum…' },
    { key: 'saving', label: 'Locking this device…' },
    { key: 'signing-in', label: 'Signing you in…' },
];

export default function PasswordStep() {
    const router = useRouter();
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [accepted, setAccepted] = useState(false);
    const [words, setWords] = useState<string[] | null>(null);
    const [error, setError] = useState('');
    const result = passwordResult(password);
    const matching = password.length > 0 && password === confirm;
    const ready = result.ok && matching && accepted && Boolean(words);
    const [phase, setPhase] = useState<CreatePhase | null>(null);
    const [startedAt, setStartedAt] = useState<number | null>(null);

    useEffect(() => {
        const raw = window.sessionStorage.getItem(CREATE_WORDS_KEY);
        if (!raw) {
            router.replace('/app/onboarding/seed');
            return;
        }
        try {
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed) || parsed.length !== 24 || !parsed.every((word) => typeof word === 'string')) {
                router.replace('/app/onboarding/seed');
                return;
            }
            setWords(parsed as string[]);
        } catch {
            router.replace('/app/onboarding/seed');
        }
    }, [router]);

    const create = async () => {
        if (!ready || !words || phase !== null) {
            return;
        }
        setError('');
        setStartedAt(Date.now());
        try {
            await createWallet(words, password, { mode: DEFAULT_ID }, (next) => setPhase(next));
            window.sessionStorage.removeItem(CREATE_WORDS_KEY);
            router.push('/app/onboarding/ready');
        } catch (reason) {
            setPhase(null);
            setError(reason instanceof Error ? reason.message : 'Could not create the account. Nothing was saved.');
        }
    };

    const buttonLabel = !ready
        ? 'Create account'
        : phase === null
          ? 'Create account'
          : PHASES.find((item) => item.key === phase)?.label ?? 'Creating your account…';

    if (!words) {
        return null;
    }

    return (
        <Screen nav={false}>
            <div className="stg flex min-h-screen flex-col gap-14 p-[96px_22px_32px]">
                <div className="font-[600] text-[12px] uppercase leading-[normal] tracking-[.6px] text-red">Step 5 · Lock this device</div>
                <h1 className="font-[300] text-[30px] leading-[36px] tracking-[-.3px]">Set a device password</h1>
                <p className="text-[14px] leading-[1.5] text-muted">It encrypts your key on this phone. Use 12 characters or more.</p>
                <label className="flex flex-col gap-[6px] text-[12px] leading-[normal] text-muted">
                    Password
                    <input
                        className="h-48 w-full rounded-input bg-surface px-14 text-[16px]! font-[400]! text-ink shadow-[inset_0_-1px_0_#666] outline-none transition-shadow placeholder:text-muted focus:shadow-[inset_0_0_0_2px_#da291c]"
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder="12+ characters"
                        type="password"
                        value={password}
                    />
                </label>
                <label className="flex flex-col gap-[6px] text-[12px] leading-[normal] text-muted">
                    Confirm password
                    <input
                        className="h-48 w-full rounded-input bg-surface px-14 text-[16px]! font-[400]! text-ink shadow-[inset_0_-1px_0_#666] outline-none transition-shadow placeholder:text-muted focus:shadow-[inset_0_0_0_2px_#da291c]"
                        onChange={(event) => setConfirm(event.target.value)}
                        placeholder="Repeat password"
                        type="password"
                        value={confirm}
                    />
                </label>
                <div className="grid grid-cols-[repeat(4,minmax(0,1fr))] gap-4">
                    {[0, 1, 2, 3].map((segment) => (
                        <span
                            key={segment}
                            className={`h-[4px] rounded-pill transition-colors duration-300 ${
                                segment < result.level ? (result.ok ? 'bg-green' : 'bg-red') : 'bg-surface'
                            }`}
                        />
                    ))}
                </div>
                <PasswordRules value={password} />
                <div className={`text-[13px] leading-[normal] ${matching ? 'text-muted' : 'text-red-text'}`}>
                    {password && !matching ? 'Passwords do not match.' : result.ok ? 'Strong enough.' : `${result.remaining.length} rules left`}
                </div>
                <label className="flex items-start gap-[10px] text-[14px] leading-[1.4] text-soft">
                    <input
                        checked={accepted}
                        className="mt-[2px] accent-red"
                        onChange={(event) => setAccepted(event.target.checked)}
                        type="checkbox"
                    />
                    <span>If I lose this phone and my recovery phrase, my funds are gone. PhilaePay cannot recover them.</span>
                </label>

                {phase !== null ? <SubmitState active={phase} phases={PHASES} startedAt={startedAt} /> : null}
                {error ? <SubmitError message={error} onRetry={create} /> : null}
                <div className="flex-1" />
                <Button
                    className="font-[600]! text-[14px]!"
                    disabled={!ready || phase !== null}
                    loading={phase !== null}
                    onClick={create}
                    type="button"
                >
                    {buttonLabel}
                </Button>
            </div>
        </Screen>
    );
}
