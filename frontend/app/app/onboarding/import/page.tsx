'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { english } from 'viem/accounts';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { discoverModes, isMnemonicValid, type DetectionEvidence, type DiscoveryResult } from '@/lib/account';
import { DEFAULT_ID, phraseLength, type DerivationId } from '@/lib/derivation';
import {
    RESTORE_ACCOUNT_KEY,
    RESTORE_ADDRESS_KEY,
    RESTORE_MODE_KEY,
    RESTORE_PASSPHRASE_KEY,
    RESTORE_WORDS_KEY,
} from '@/lib/recovery';

const WORD_COUNT = 24;

export default function ImportStep() {
    const router = useRouter();
    const [words, setWords] = useState<string[]>(Array.from({ length: WORD_COUNT }, () => ''));
    const [passphrase, setPassphrase] = useState('');
    const [discovery, setDiscovery] = useState<DiscoveryResult | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const cleaned = words.map((word) => word.trim().toLowerCase());
    const filled = cleaned.filter(Boolean).length;
    const lastFilled = cleaned.reduce((last, word, index) => (word !== '' ? index : last), -1);
    const badIndex = cleaned.findIndex((word) => word !== '' && !english.includes(word));
    const length = phraseLength(cleaned);
    const contiguous = lastFilled + 1 === filled;
    let valid = false;
    if (length !== 0 && contiguous && badIndex < 0) {
        try {
            valid = isMnemonicValid(cleaned);
        } catch {
            valid = false;
        }
    }
    const message = badIndex >= 0
        ? `Word ${badIndex + 1} is not a recovery word. Check the spelling.`
        : !contiguous
            ? 'Fill the words in order, with no gaps.'
            : filled === length && !valid
                ? 'These words do not match an account. Check the order.'
                : `${filled} of ${WORD_COUNT} words`;

    const update = (index: number, value: string) => {
        const next = [...words];
        const parts = value.trim().split(/\s+/).filter(Boolean);
        if (parts.length > 1) {
            parts.slice(0, WORD_COUNT - index).forEach((part, offset) => {
                next[index + offset] = part;
            });
        } else {
            next[index] = value;
        }
        setWords(next);
        setDiscovery(null);
    };

    const paste = async () => {
        let text = '';
        try {
            text = await navigator.clipboard.readText();
        } catch {
            text = '';
        }
        const parts = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const usable = parts.length === 12 || parts.length === 24;
        setWords(usable ? parts : words);
        setDiscovery(null);
    };

    const proceed = (mode: DerivationId) => {
        window.sessionStorage.setItem(RESTORE_WORDS_KEY, JSON.stringify(cleaned.filter(Boolean)));
        window.sessionStorage.setItem(RESTORE_ACCOUNT_KEY, '0');
        window.sessionStorage.setItem(RESTORE_ADDRESS_KEY, '0');
        window.sessionStorage.setItem(RESTORE_MODE_KEY, mode);
        if (passphrase) {
            window.sessionStorage.setItem(RESTORE_PASSPHRASE_KEY, passphrase);
        } else {
            window.sessionStorage.removeItem(RESTORE_PASSPHRASE_KEY);
        }
        router.push('/app/onboarding/restore');
    };

    /**
     * Derive every registered mode for these words and read the chain for each
     * before the user commits. One conclusive match resolves the mode; several
     * evidence-backed accounts are shown and picked by the owner; no evidence at
     * all means a new phrase, which takes the default mode.
     */
    const scan = async () => {
        setBusy(true);
        setError('');
        try {
            setDiscovery(await discoverModes(cleaned.filter(Boolean), { passphrase: passphrase || undefined }));
        } catch {
            setError('Could not reach the network. Try again.');
        } finally {
            setBusy(false);
        }
    };

    const next = async () => {
        if (!valid || busy) {
            return;
        }
        if (!discovery) {
            await scan();
            return;
        }
        const target = discovery.isNew
            ? DEFAULT_ID
            : discovery.chosen ?? (discovery.accounts.length === 1 ? discovery.accounts[0].mode : null);
        if (target) {
            proceed(target);
        }
    };

    const result = discovery
        ? discovery.isNew
            ? 'New phrase. A new account will be created.'
            : discovery.accounts.length > 1
                ? 'This phrase matches two accounts. Choose one.'
                : 'This phrase already owns an account on this device\'s network.'
        : '';

    return (
        <Screen nav={false}>
            <div className="stg flex min-h-screen flex-col gap-14 p-[96px_22px_32px]">
                <div className="font-[600] text-[12px] uppercase leading-[normal] tracking-[.6px] text-red">Restore · Step 1 of 2</div>
                <h1 className="font-[300] text-[30px] leading-[36px] tracking-[-.3px]">Enter your recovery phrase</h1>
                <p className="text-[14px] leading-[1.5] text-muted">The 24 words you wrote down, in order. They stay on this device and are never sent anywhere.</p>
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
                <label className="flex flex-col gap-[6px] text-[12px] leading-[normal] text-muted">
                    BIP39 passphrase (optional)
                    <input
                        className="h-48 w-full rounded-input bg-surface px-14 text-[15px]! font-[400]! text-ink shadow-[inset_0_-1px_0_#666] outline-none transition-shadow placeholder:text-muted focus:shadow-[inset_0_0_0_2px_#da291c]"
                        onChange={(event) => {
                            setPassphrase(event.target.value);
                            setDiscovery(null);
                        }}
                        placeholder="Leave empty if you never set one"
                        type="password"
                        value={passphrase}
                    />
                </label>
                <div className={`text-[13px] leading-[normal] ${badIndex >= 0 || !contiguous || (filled > 0 && filled === length && !valid) ? 'text-red-text' : 'text-muted'}`}>{message}</div>
                {error ? <div className="text-[13px] leading-[normal] text-red-text">{error}</div> : null}
                {discovery ? <div className="text-[13px] leading-[normal] text-muted">{result}</div> : null}
                {discovery && discovery.accounts.length > 0 ? (
                    <div className="flex flex-col gap-8">
                        {discovery.accounts.map((account: DetectionEvidence) => (
                            <button
                                className={`flex items-center justify-between rounded-card bg-surface px-14 py-12 text-left transition ${
                                    discovery.accounts.length > 1 ? 'hover:bg-canvas' : ''
                                }`}
                                disabled={busy || discovery.accounts.length < 2}
                                key={account.mode}
                                onClick={() => proceed(account.mode)}
                                type="button"
                            >
                                <span className="font-[600] text-[14px]">{account.mode}</span>
                                <span className="font-mono text-[12px] text-muted">{account.address}</span>
                            </button>
                        ))}
                    </div>
                ) : null}
                <button
                    className="flex min-h-[40px] items-center justify-center gap-8 rounded-button px-16 font-[600] text-[14px] tracking-[.4px] text-ink ring-1 ring-inset ring-outline transition hover:bg-surface active:scale-[.97]"
                    onClick={paste}
                    type="button"
                >
                    Paste all 24 words
                </button>
                <div className="flex-1" />
                <Button
                    className={`font-[600]! text-[14px]! ${valid && !busy ? '' : 'opacity-[.4]!'}`}
                    onClick={next}
                    type="button"
                >
                    Continue
                </Button>
            </div>
        </Screen>
    );
}
