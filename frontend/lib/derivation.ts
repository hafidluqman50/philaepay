import { mnemonicToEntropy, mnemonicToSeedSync } from '@scure/bip39';
import { english } from 'viem/accounts';
import { keccak256, toBytes, type Hex } from 'viem';
import {
    DOMAIN_BIP39,
    DOMAIN_LEGACY,
    bytesToHex,
    keygenFromSeed32,
    pkHashOf,
    seed32From,
    type MlDsaKey,
} from './mldsa';

/**
 * Mode-aware wallet derivation: phrase → ML-DSA key → `pkHash` → salt.
 *
 * Pure: no RPC, no DOM, no `window`. `docs/derivation.md` is the normative spec
 * and `vectors.test.ts` keeps this file and that document in step.
 *
 * A mode is a registry entry, never a branch. Adding a mode means appending one
 * `DerivationSpec` to `DERIVATIONS` plus its vector — the phrase walk, the vault
 * format, the address computation and every existing account stay untouched.
 */

/** Stable id, stored in the vault verbatim, never reused. */
export type DerivationId = string;

export type DerivationSpec = {
    id: DerivationId;
    kind: 'frozen' | 'standard' | 'adopted';
    /** Mode-specific input → the 32-byte ML-DSA seed for `index`. */
    seed32: (words: string[], passphrase: string | undefined, index: number) => Uint8Array;
    /** Salt domain tag, without the trailing `:` or the phrase. */
    saltTag: string;
};

export type DerivationOptions = {
    mode: DerivationId;
    passphrase?: string;
    index?: number;
};

export type DerivedWallet = {
    mode: DerivationId;
    index: number;
    key: MlDsaKey;
    publicKey: Hex;
    pkHash: Hex;
    salt: Hex;
};

/** BIP39 entropy of the phrase. The legacy mode's IKM. */
export function entropyOf(words: string[]): Uint8Array {
    return mnemonicToEntropy(normalizePhrase(words), english);
}

/** The 64-byte BIP39 seed of the phrase. The standard mode's IKM. */
export function bip39SeedOf(words: string[], passphrase?: string): Uint8Array {
    return mnemonicToSeedSync(normalizePhrase(words), passphrase);
}

/** Single spaces, lowercase, no other rewriting. */
export function normalizePhrase(words: string[]): string {
    return words.join(' ').trim().toLowerCase();
}

/** 0 means this app accepts no phrase of that length. */
export function phraseLength(words: string[]): 12 | 24 | 0 {
    const filled = words.filter((word) => word.trim() !== '').length;

    if (filled === 12) {
        return 12;
    }
    if (filled === 24) {
        return 24;
    }

    return 0;
}

const LEGACY: DerivationSpec = {
    id: 'legacy',
    kind: 'frozen',
    // The passphrase is ignored: legacy consumes the entropy, which has no passphrase input.
    seed32: (words, _passphrase, index) => seed32From(entropyOf(words), DOMAIN_LEGACY, index),
    saltTag: 'philaepay/salt/v1',
};

const BIP39: DerivationSpec = {
    id: 'bip39',
    kind: 'standard',
    seed32: (words, passphrase, index) => seed32From(bip39SeedOf(words, passphrase), DOMAIN_BIP39, index),
    saltTag: 'philaepay/salt/bip39/v1',
};

/** Probe order. Register a mode here and nothing else changes. */
export const DERIVATIONS: readonly DerivationSpec[] = [BIP39, LEGACY];

/** Default for a wallet created in this app (D-5). An import takes evidence over this. */
export const DEFAULT_ID: DerivationId = 'bip39';

/** Throws on an unknown id. Never guesses. */
export function specFor(mode: DerivationId): DerivationSpec {
    const spec = DERIVATIONS.find((candidate) => candidate.id === mode);

    if (!spec) {
        throw new Error(`Unknown derivation mode: ${mode}`);
    }

    return spec;
}

/** Salt of one mode, built from its tag. `phrase` must already be normalised. */
export function saltForSpec(phrase: string, index: number, spec: DerivationSpec): Hex {
    return keccak256(toBytes(`${spec.saltTag}:${phrase}#${index}`));
}

export function saltFor(phrase: string, index: number, mode: DerivationId): Hex {
    return saltForSpec(phrase, index, specFor(mode));
}

/**
 * The whole chain except the factory lookup, driven by an explicit spec so a mode
 * that is registered only for one call (discovery over an injected list) works too.
 */
export function deriveForSpec(
    spec: DerivationSpec,
    words: string[],
    passphrase?: string,
    index = 0,
): DerivedWallet {
    if (phraseLength(words) === 0) {
        throw new Error('A recovery phrase must be 12 or 24 words.');
    }
    const seed32 = spec.seed32(words, passphrase, index);
    const key = keygenFromSeed32(seed32);

    return {
        mode: spec.id,
        index,
        key,
        publicKey: `0x${bytesToHex(key.publicKey)}` as Hex,
        pkHash: pkHashOf(key.publicKey),
        salt: saltForSpec(normalizePhrase(words), index, spec),
    };
}

export function deriveWallet(words: string[], options: DerivationOptions = { mode: DEFAULT_ID }): DerivedWallet {
    return deriveForSpec(specFor(options.mode), words, options.passphrase, options.index ?? 0);
}
