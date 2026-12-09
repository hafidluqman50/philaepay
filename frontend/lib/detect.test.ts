import { describe, expect, it } from 'vitest';
import type { Address, Hex } from 'viem';
import { discoverModes, type ChainProbeSurface } from './account';
import {
    DERIVATIONS,
    bip39SeedOf,
    deriveForSpec,
    specFor,
    type DerivationSpec,
    type DerivedWallet,
} from './derivation';
import { seed32From } from './mldsa';

/**
 * Detection precedence with an injected probe and an injected spec list. No network:
 * the mesh of chain reads lives behind `ChainProbeSurface`, and the candidate address
 * behind `probe.address`, so a test can describe any chain state it wants.
 */

const PHRASE = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'.split(' ');
const ZERO_HASH = `0x${'00'.repeat(32)}` as Hex;

/** A deterministic stand-in for the factory's CREATE2 address. */
function fakeAddress(salt: string): Address {
    return `0x${salt.slice(2, 42)}` as Address;
}

/**
 * A third-party mode, registered only for one call: same BIP39 seed, its own domain
 * string and its own salt tag. Adding a mode is exactly this — no change to the phrase
 * walk, the vault format, the address computation or any existing account.
 */
const SYNTHETIC: DerivationSpec = {
    id: 'synthetic-mldsa-1',
    kind: 'adopted',
    seed32: (words, passphrase, index) =>
        seed32From(bip39SeedOf(words, passphrase), 'philaepay/mldsa65/synthetic/v1', index),
    saltTag: 'philaepay/salt/synthetic/v1',
};

const legacy = deriveForSpec(specFor('legacy'), PHRASE);
const standard = deriveForSpec(specFor('bip39'), PHRASE);
const synthetic = deriveForSpec(SYNTHETIC, PHRASE);

type ChainState = {
    deployed: boolean;
    keyHash?: Hex;
    balance?: bigint;
};

function probeFor(state: Record<string, ChainState>): ChainProbeSurface {
    const lookup = (address: Address): ChainState | undefined => state[address.toLowerCase()];

    return {
        address: async (_pkHash: Hex, salt: Hex) => fakeAddress(salt),
        deployed: async (address) => lookup(address)?.deployed ?? false,
        keyHash: async (address) => lookup(address)?.keyHash ?? ZERO_HASH,
        balance: async (address) => lookup(address)?.balance ?? 0n,
    };
}

function slot(wallet: DerivedWallet, chain: ChainState): Record<string, ChainState> {
    return { [fakeAddress(wallet.salt).toLowerCase()]: chain };
}

describe('discoverModes', () => {
    it('resolves the mode when exactly one deployed account has a matching PK_HASH', async () => {
        const result = await discoverModes(PHRASE, {
            probe: probeFor(slot(legacy, { deployed: true, keyHash: legacy.pkHash })),
        });

        expect(result.chosen).toBe('legacy');
        expect(result.isNew).toBe(false);
        expect(result.probed).toEqual(['bip39', 'legacy']);
        expect(result.accounts).toHaveLength(1);
        expect(result.accounts[0]).toMatchObject({
            mode: 'legacy',
            address: fakeAddress(legacy.salt),
            deployed: true,
            keyHashMatches: true,
            balance: 0n,
        });
    });

    it('resolves the standard mode the same way', async () => {
        const result = await discoverModes(PHRASE, {
            probe: probeFor(slot(standard, { deployed: true, keyHash: standard.pkHash })),
        });

        expect(result.chosen).toBe('bip39');
        expect(result.accounts.map((account) => account.mode)).toEqual(['bip39']);
    });

    it('accepts a funded but undeployed account without choosing it silently', async () => {
        const result = await discoverModes(PHRASE, {
            probe: probeFor({
                ...slot(legacy, { deployed: true, keyHash: legacy.pkHash }),
                ...slot(standard, { deployed: false, balance: 3_000_000n }),
            }),
        });

        expect(result.chosen).toBeNull();
        expect(result.isNew).toBe(false);
        expect(result.accounts).toHaveLength(2);
        expect(result.accounts[0]).toMatchObject({ mode: 'legacy', keyHashMatches: true });
        expect(result.accounts[1]).toMatchObject({ mode: 'bip39', deployed: false, balance: 3_000_000n });
    });

    it('shows every account and refuses to choose when two modes have evidence', async () => {
        const result = await discoverModes(PHRASE, {
            probe: probeFor({
                ...slot(legacy, { deployed: true, keyHash: legacy.pkHash }),
                ...slot(standard, { deployed: true, keyHash: standard.pkHash }),
            }),
        });

        expect(result.chosen).toBeNull();
        expect(result.accounts.map((account) => account.mode)).toEqual(['bip39', 'legacy']);
        expect(result.isNew).toBe(false);
    });

    it('treats a deployed account whose PK_HASH does not match as not ours', async () => {
        const result = await discoverModes(PHRASE, {
            probe: probeFor(slot(legacy, { deployed: true, keyHash: standard.pkHash })),
        });

        expect(result.accounts).toHaveLength(0);
        expect(result.chosen).toBeNull();
        expect(result.isNew).toBe(true);
    });

    it('reports a new phrase when no candidate has evidence', async () => {
        const result = await discoverModes(PHRASE, { probe: probeFor({}) });

        expect(result.isNew).toBe(true);
        expect(result.chosen).toBeNull();
        expect(result.accounts).toEqual([]);
        expect(result.probed).toEqual(['bip39', 'legacy']);
    });

    it('discovers a synthetic third mode with no change to the phrase walk', async () => {
        const result = await discoverModes(PHRASE, {
            specs: [...DERIVATIONS, SYNTHETIC],
            probe: probeFor(slot(synthetic, { deployed: true, keyHash: synthetic.pkHash })),
        });

        expect(result.probed).toEqual(['bip39', 'legacy', 'synthetic-mldsa-1']);
        expect(result.chosen).toBe('synthetic-mldsa-1');
        expect(result.accounts).toHaveLength(1);
        expect(result.accounts[0].address).toBe(fakeAddress(synthetic.salt));

        // the synthetic mode was never registered globally
        expect(() => specFor(SYNTHETIC.id)).toThrow(/Unknown derivation mode/);
        // and the two shipped modes still derive what they always did
        expect(deriveForSpec(specFor('legacy'), PHRASE).pkHash).toBe(legacy.pkHash);
    });

    it('uses the passphrase for the standard mode only', async () => {
        const withPassphrase = deriveForSpec(specFor('bip39'), PHRASE, 'TREZOR');
        const result = await discoverModes(PHRASE, {
            passphrase: 'TREZOR',
            probe: probeFor(slot(withPassphrase, { deployed: true, keyHash: withPassphrase.pkHash })),
        });

        expect(result.chosen).toBe('bip39');
        expect(result.accounts[0].address).toBe(fakeAddress(withPassphrase.salt));
    });
});
