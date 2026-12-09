import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bytesToHex } from './mldsa';
import { bip39SeedOf, deriveForSpec, entropyOf, normalizePhrase, specFor } from './derivation';

/**
 * doc ↔ code parity. Every fenced vector block in docs/derivation.md is parsed and
 * recomputed here, so a doc edit that is not matched by a code change fails the suite.
 *
 * `address` is the one value that cannot be recomputed without a node: it comes from
 * the factory's `accountAddress` view. It is checked for shape, and the value itself
 * is printed by `scripts/derive.mjs` (see docs/derivation.md §7).
 */

type Vector = {
    mode: string;
    phrase: string;
    passphrase?: string;
    index: number;
    entropy?: string;
    bip39Seed?: string;
    seed32: string;
    pkHash: string;
    salt: string;
    address?: string;
};

const DOC = new URL('../../docs/derivation.md', import.meta.url);

function parseVectors(markdown: string): Vector[] {
    const blocks = [...markdown.matchAll(/```text\n([\s\S]*?)```/g)].map((match) => match[1]);
    const vectors: Vector[] = [];

    for (const block of blocks) {
        const fields: Record<string, string> = {};
        for (const line of block.split('\n')) {
            const match = /^([A-Za-z][A-Za-z0-9]*):\s+(.*)$/.exec(line.trimEnd());
            if (match) {
                fields[match[1]] = match[2].trim();
            }
        }
        if (!fields.mode) {
            continue;
        }
        expect(fields.phrase, 'vector without a phrase').toBeDefined();
        expect(fields.index, 'vector without an index').toBeDefined();
        expect(fields.pkHash, 'vector without a pkHash').toBeDefined();
        expect(fields.salt, 'vector without a salt').toBeDefined();
        expect(fields.seed32, 'vector without a seed32').toBeDefined();
        vectors.push({
            mode: fields.mode,
            phrase: fields.phrase,
            passphrase: fields.passphrase,
            index: Number(fields.index),
            entropy: fields.entropy,
            bip39Seed: fields.bip39Seed,
            seed32: fields.seed32,
            pkHash: fields.pkHash,
            salt: fields.salt,
            address: fields.address,
        });
    }

    return vectors;
}

const markdown = readFileSync(DOC, 'utf8');
const vectors = parseVectors(markdown);

describe('docs/derivation.md vectors', () => {
    it('publishes a vector for every registered mode', () => {
        // one mode per registry entry at minimum
        expect(new Set(vectors.map((vector) => vector.mode))).toEqual(new Set(['legacy', 'bip39']));
        expect(vectors.length).toBeGreaterThanOrEqual(2);
    });

    for (const vector of vectors) {
        const label = `${vector.mode} index ${vector.index}`;

        it(`matches the code: ${label}`, () => {
            const words = vector.phrase.split(' ');
            const spec = specFor(vector.mode);
            const wallet = deriveForSpec(spec, words, vector.passphrase, vector.index);

            expect(normalizePhrase(words)).toBe(vector.phrase);
            expect(`0x${bytesToHex(spec.seed32(words, vector.passphrase, vector.index))}`).toBe(vector.seed32);
            expect(wallet.pkHash).toBe(vector.pkHash);
            expect(wallet.salt).toBe(vector.salt);
        });

        if (vector.entropy) {
            it(`matches the published entropy: ${label}`, () => {
                expect(`0x${bytesToHex(entropyOf(vector.phrase.split(' ')))}`).toBe(vector.entropy);
            });
        }

        if (vector.bip39Seed) {
            it(`matches the published BIP39 seed: ${label}`, () => {
                expect(`0x${bytesToHex(bip39SeedOf(vector.phrase.split(' '), vector.passphrase))}`).toBe(
                    vector.bip39Seed,
                );
            });
        }

        if (vector.address) {
            it(`publishes a well-formed address: ${label}`, () => {
                expect(vector.address).toMatch(/^0x[0-9a-fA-F]{40}$/);
            });
        }
    }

    it('documents the BIP39 reference seed it claims', () => {
        const trezor = vectors.find((vector) => vector.passphrase === 'TREZOR');

        expect(trezor?.bip39Seed).toBe(
            '0xc55257c360c07c72029aebc1b53c05ed0362ada38ead3e3e9efa3708e53495531f09a6987599d18264c1e1c92f2cf141630c7a3c4ab7c81b2f001698e7463b04',
        );
    });
});
