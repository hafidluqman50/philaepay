import { describe, expect, it } from 'vitest';
import { mnemonicToSeedSync } from '@scure/bip39';
import { keccak256, toBytes } from 'viem';
import { bytesToHex } from './mldsa';
import {
    DEFAULT_ID,
    DERIVATIONS,
    bip39SeedOf,
    deriveWallet,
    entropyOf,
    normalizePhrase,
    phraseLength,
    saltFor,
    specFor,
} from './derivation';

// Captured from the pre-refactor code path (`deriveKey` + `saltFromPhrase`) before
// anything was changed. These literals are the "bit-for-bit" proof: they are not
// edited afterwards, they are not regenerated, and any change to them invalidates
// the migration to the mode registry.
const LEGACY_12_WORDS = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'.split(' ');
const LEGACY_24_WORDS = `${Array.from({ length: 23 }, () => 'abandon').join(' ')} art`.split(' ');

const GOLDEN = {
    twelve: {
        index0: {
            entropy: '0x00000000000000000000000000000000',
            seed32: '0x3682f88a772e7b5406416be2c24ac02c512af490faa64871e9b6b5e26f3914b7',
            pkHash: '0x346a7d51a8a1762c2093ec877b930966ff9e8b9498a3fd061ba6ae164729071c',
            salt: '0x8d9378b26f93d18ee0546cb01e19cf16d61308391f9a37ac177f03d0442aa5d4',
        },
        index1: {
            seed32: '0x16d34b46216d5c8c6a373466913ec22e8dc25de14b54954736fcb28497916882',
            pkHash: '0x2ba4e1727cadabe7132fa76b3208abe8725641975a0eeb1edef28f1318a877a5',
            salt: '0xe8715943abc55c6cbaeef6849fab63e368bb389f22aa7ffa5f856c1a6b76b477',
        },
    },
    twentyFour: {
        index0: {
            entropy: '0x0000000000000000000000000000000000000000000000000000000000000000',
            seed32: '0x5b9c4b9c5612506b20e7c6fa5566fc65a31a67bf2dfa04522d66fdf24fb3c5ff',
            pkHash: '0x8682e90811f7249a6a4cb28e40a0502c7289a84bc0b08c1f28ed7c3557569a27',
            salt: '0xad23d5255fd3107268faa79aab92acaed8c76481b103faf4cb590f43925cb412',
        },
        index1: {
            seed32: '0x93efcaaeed101eae035762300d219fe08ea18d4ec04a2912e7ce0089e1a5569b',
            pkHash: '0xc4bb98d95a50d359c4ee27ae5c0fee8f1f02c2f83180516b20446100e32e29cc',
            salt: '0xc01a578adb9d8abc4a109969ccdb541446f4f98c293b551298899b8393176feb',
        },
    },
} as const;

// The published BIP39 test vector: entropy 0x00…00, passphrase TREZOR.
// Source: trezor/python-mnemonic vectors.json, first English entry.
const TREZOR_SEED = 'c55257c360c07c72029aebc1b53c05ed0362ada38ead3e3e9efa3708e53495531f09a6987599d18264c1e1c92f2cf141630c7a3c4ab7c81b2f001698e7463b04';

describe('legacy goldens (captured before the refactor)', () => {
    it('reproduces the 12-word index-0 constants exactly', () => {
        const wallet = deriveWallet(LEGACY_12_WORDS, { mode: 'legacy' });

        expect(bytesToHex(entropyOf(LEGACY_12_WORDS))).toBe(GOLDEN.twelve.index0.entropy.replace(/^0x/, ''));
        expect(wallet.mode).toBe('legacy');
        expect(wallet.index).toBe(0);
        expect(wallet.pkHash).toBe(GOLDEN.twelve.index0.pkHash);
        expect(wallet.salt).toBe(GOLDEN.twelve.index0.salt);
        expect(specFor('legacy').seed32(LEGACY_12_WORDS, undefined, 0)).toEqual(
            Uint8Array.from(Buffer.from(GOLDEN.twelve.index0.seed32.slice(2), 'hex')),
        );
    });

    it('reproduces the 12-word index-1 constants exactly', () => {
        const wallet = deriveWallet(LEGACY_12_WORDS, { mode: 'legacy', index: 1 });

        expect(wallet.pkHash).toBe(GOLDEN.twelve.index1.pkHash);
        expect(wallet.salt).toBe(GOLDEN.twelve.index1.salt);
        expect(`0x${bytesToHex(specFor('legacy').seed32(LEGACY_12_WORDS, undefined, 1))}`).toBe(
            GOLDEN.twelve.index1.seed32,
        );
    });

    it('reproduces the 24-word constants exactly', () => {
        const zero = deriveWallet(LEGACY_24_WORDS, { mode: 'legacy' });
        const one = deriveWallet(LEGACY_24_WORDS, { mode: 'legacy', index: 1 });

        expect(`0x${bytesToHex(entropyOf(LEGACY_24_WORDS))}`).toBe(GOLDEN.twentyFour.index0.entropy);
        expect(zero.pkHash).toBe(GOLDEN.twentyFour.index0.pkHash);
        expect(zero.salt).toBe(GOLDEN.twentyFour.index0.salt);
        expect(one.pkHash).toBe(GOLDEN.twentyFour.index1.pkHash);
        expect(one.salt).toBe(GOLDEN.twentyFour.index1.salt);
    });

    it('keeps the raw salt string of the old saltFromPhrase', () => {
        const phrase = normalizePhrase(LEGACY_12_WORDS);

        // the pre-refactor code hashed exactly this string
        expect(saltFor(phrase, 0, 'legacy')).toBe(keccak256(toBytes(`philaepay/salt/v1:${phrase}#0`)));
        expect(saltFor(phrase, 0, 'legacy')).toBe(GOLDEN.twelve.index0.salt);
    });
});

describe('BIP39 reference seed', () => {
    it('is the published seed for that vector', () => {
        expect(bytesToHex(bip39SeedOf(LEGACY_12_WORDS, 'TREZOR'))).toBe(TREZOR_SEED);
        expect(bytesToHex(mnemonicToSeedSync(normalizePhrase(LEGACY_12_WORDS), 'TREZOR'))).toBe(TREZOR_SEED);
    });

    it('changes the standard account and leaves the legacy one alone', () => {
        const plain = deriveWallet(LEGACY_12_WORDS, { mode: 'bip39' });
        const withPassphrase = deriveWallet(LEGACY_12_WORDS, { mode: 'bip39', passphrase: 'TREZOR' });
        const legacyPlain = deriveWallet(LEGACY_12_WORDS, { mode: 'legacy' });
        const legacyWithPassphrase = deriveWallet(LEGACY_12_WORDS, { mode: 'legacy', passphrase: 'TREZOR' });

        expect(withPassphrase.pkHash).not.toBe(plain.pkHash);
        expect(withPassphrase.salt).toBe(plain.salt); // the salt carries the phrase, never the passphrase
        expect(legacyWithPassphrase.pkHash).toBe(legacyPlain.pkHash);
        expect(legacyWithPassphrase.salt).toBe(legacyPlain.salt);
    });
});

describe('mode separation', () => {
    it('never produces the same key or salt for one phrase', () => {
        const legacy = deriveWallet(LEGACY_12_WORDS, { mode: 'legacy' });
        const standard = deriveWallet(LEGACY_12_WORDS, { mode: 'bip39' });

        expect(standard.pkHash).not.toBe(legacy.pkHash);
        expect(standard.salt).not.toBe(legacy.salt);
        expect(specFor('legacy').saltTag).not.toBe(specFor('bip39').saltTag);
    });

    it('carries the mode on the result', () => {
        expect(deriveWallet(LEGACY_12_WORDS, { mode: 'legacy' }).mode).toBe('legacy');
        expect(deriveWallet(LEGACY_12_WORDS, { mode: 'bip39' }).mode).toBe('bip39');
    });
});

describe('registry', () => {
    it('ships exactly two modes and a default that exists', () => {
        expect(DERIVATIONS.map((spec) => spec.id)).toEqual(['bip39', 'legacy']);
        expect(DEFAULT_ID).toBe('bip39');
        expect(specFor(DEFAULT_ID).id).toBe(DEFAULT_ID);
    });

    it('throws on an unknown mode instead of guessing', () => {
        expect(() => specFor('not-a-mode')).toThrow(/Unknown derivation mode/);
        expect(() => deriveWallet(LEGACY_12_WORDS, { mode: 'not-a-mode' })).toThrow(/Unknown derivation mode/);
    });
});

describe('phrase length', () => {
    it('accepts only 12 or 24 words', () => {
        expect(phraseLength(LEGACY_12_WORDS)).toBe(12);
        expect(phraseLength(LEGACY_24_WORDS)).toBe(24);
        expect(phraseLength(LEGACY_12_WORDS.slice(0, 11))).toBe(0);
        expect(phraseLength(Array.from({ length: 24 }, () => ''))).toBe(0);
        expect(phraseLength([...LEGACY_12_WORDS, 'abandon'])).toBe(0);
    });

    it('refuses to derive for a phrase of another length', () => {
        expect(() => deriveWallet(LEGACY_12_WORDS.slice(0, 11))).toThrow(/12 or 24 words/);
    });
});
