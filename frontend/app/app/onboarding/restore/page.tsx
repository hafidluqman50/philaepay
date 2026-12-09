'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/Button';
import { PasswordRules } from '@/components/PasswordRules';
import { Screen } from '@/components/Screen';
import { createWallet } from '@/lib/onboard';
import { DEFAULT_ID, type DerivationId } from '@/lib/derivation';
import { passwordResult } from '@/lib/password';
import { PRIMARY_ACCOUNT_KEY, PRIMARY_ADDRESS_INDEX_KEY, PRIMARY_ADDRESS_KEY, RESTORE_ACCOUNT_KEY, RESTORE_ADDRESS_KEY, RESTORE_MODE_KEY, RESTORE_PASSPHRASE_KEY, RESTORE_WORDS_KEY } from '@/lib/recovery';

function modeLabel(mode: DerivationId): string {
    if (mode === 'bip39') {
        return 'BIP39';
    }
    if (mode === 'legacy') {
        return 'Legacy';
    }

    return mode;
}

export default function RestoreStep() {
    const router = useRouter();
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [accepted, setAccepted] = useState(false);
    const [words, setWords] = useState<string[] | null>(null);
    const [accountIndex, setAccountIndex] = useState(0);
    const [addressIndex, setAddressIndex] = useState(0);
    const [mode, setMode] = useState<DerivationId>(DEFAULT_ID);
    const [passphrase, setPassphrase] = useState<string | undefined>(undefined);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const result = passwordResult(password);
    const matching = password.length > 0 && password === confirm;
    const ready = result.ok && matching && accepted;

    useEffect(() => {
        const raw = window.sessionStorage.getItem(RESTORE_WORDS_KEY);
        if (!raw) {
            router.replace('/app/onboarding/import');
            return;
        }
        let parsed: unknown;
        try {
            parsed = JSON.parse(raw);
        } catch {
            router.replace('/app/onboarding/import');
            return;
        }
        // both phrase lengths are accepted: 12 and 24 words
        if (
            !Array.isArray(parsed) ||
            (parsed.length !== 12 && parsed.length !== 24) ||
            !parsed.every((word) => typeof word === 'string')
        ) {
            router.replace('/app/onboarding/import');
            return;
        }
        setWords(parsed as string[]);
        setAccountIndex(Number(window.sessionStorage.getItem(RESTORE_ACCOUNT_KEY) ?? 0));
        setAddressIndex(Number(window.sessionStorage.getItem(RESTORE_ADDRESS_KEY) ?? 0));
        setMode(window.sessionStorage.getItem(RESTORE_MODE_KEY) ?? DEFAULT_ID);
        setPassphrase(window.sessionStorage.getItem(RESTORE_PASSPHRASE_KEY) ?? undefined);
    }, [router]);

    const restore = async () => {
        if (!ready || !words || busy) {
            return;
        }
        setError('');
        setBusy(true);
        try {
            // The mode comes from the import step's discovery. No re-detection here.
            await createWallet(words, password, { mode, passphrase, index: accountIndex });
            window.sessionStorage.removeItem(RESTORE_WORDS_KEY);
            window.sessionStorage.removeItem(RESTORE_ACCOUNT_KEY);
            window.sessionStorage.removeItem(RESTORE_ADDRESS_KEY);
            window.sessionStorage.removeItem(RESTORE_MODE_KEY);
            window.sessionStorage.removeItem(RESTORE_PASSPHRASE_KEY);
            router.push('/app/onboarding/ready');
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'Could not restore the account');
        } finally {
            setBusy(false);
        }
    };

    return (
        <Screen nav={false}>
            <div className="stg flex min-h-screen flex-col gap-14 p-[96px_22px_32px]">
                <div className="font-[600] text-[12px] uppercase leading-[normal] tracking-[.6px] text-red">Restore · Step 2 of 2 · {modeLabel(mode)}</div>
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
                {error ? <div className="text-[13px] leading-[normal] text-red-text">{error}</div> : null}
                <div className="flex-1" />
                <Button className={`font-[600]! text-[14px]! ${ready ? '' : 'opacity-[.4]!'}`} onClick={restore} type="button">
                    Restore account
                </Button>
            </div>
        </Screen>
    );
}
