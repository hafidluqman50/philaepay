import { createPublicClient, http, type Address, type Hex } from 'viem';
import { english } from 'viem/accounts';
import { generateMnemonic, validateMnemonic } from '@scure/bip39';
import { bytesToHex, hexToBytes, pkHashOf, signDigest, type MlDsaKey } from './mldsa';
import {
    DERIVATIONS,
    DEFAULT_ID,
    deriveForSpec,
    deriveWallet,
    saltFor,
    type DerivationId,
    type DerivationOptions,
    type DerivationSpec,
    type DerivedWallet,
} from './derivation';
import { TOKEN, erc20Abi } from './chain';

const RPC_URL_ENV = process.env.NEXT_PUBLIC_RPC_URL;
if (!RPC_URL_ENV) {
    throw new Error('NEXT_PUBLIC_RPC_URL is not set. It is required; there is no fallback.');
}
const RPC_URL: string = RPC_URL_ENV as string;


const FACTORY_ENV = process.env.NEXT_PUBLIC_FACTORY_ADDRESS;
if (!FACTORY_ENV) {
    throw new Error('NEXT_PUBLIC_FACTORY_ADDRESS is not set. It is required; there is no fallback.');
}
const FACTORY: Address = FACTORY_ENV as Address;


const client = createPublicClient({ transport: http(RPC_URL) });

const factoryAbi = [
    {
        type: 'function',
        name: 'accountAddress',
        stateMutability: 'view',
        inputs: [
            { name: 'pkHash', type: 'bytes32' },
            { name: 'salt', type: 'bytes32' },
        ],
        outputs: [{ name: '', type: 'address' }],
    },
] as const;

const keyHashAbi = [
    {
        type: 'function',
        name: 'PK_HASH',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ name: '', type: 'bytes32' }],
    },
] as const;

const ZERO_HASH = `0x${'00'.repeat(32)}` as Hex;

export type Wallet = DerivedWallet & {
    words: string[];
    address: Address;
};

export function newMnemonic(): string[] {
    return generateMnemonic(english, 256).split(' ');
}

export function isMnemonicValid(words: string[]): boolean {
    return validateMnemonic(words.join(' ').trim().toLowerCase(), english);
}

export async function walletFromWords(
    words: string[],
    options: DerivationOptions = { mode: DEFAULT_ID },
): Promise<Wallet> {
    const derived = deriveWallet(words, options);
    const address = await accountAddress(derived.pkHash, derived.salt);

    return { ...derived, words, address };
}

/** Salt of one mode. Kept for the call sites that only need the salt. */
export function saltFromPhrase(phrase: string, mode: DerivationId = 'legacy'): Hex {
    return saltFor(phrase, 0, mode);
}

export async function accountAddress(pkHash: Hex, salt: Hex): Promise<Address> {
    return client.readContract({
        address: FACTORY,
        abi: factoryAbi,
        functionName: 'accountAddress',
        args: [pkHash, salt],
    });
}

export async function accountAddressFor(
    words: string[],
    options: DerivationOptions = { mode: DEFAULT_ID },
): Promise<Address> {
    const derived = deriveWallet(words, options);

    return accountAddress(derived.pkHash, derived.salt);
}

export async function isDeployed(address: Address): Promise<boolean> {
    const code = await client.getCode({ address });

    return Boolean(code && code !== '0x');
}

/** The chain reads discovery needs. Everything that touches the network is behind this type. */
export type ChainProbe = {
    deployed: (address: Address) => Promise<boolean>;
    keyHash: (address: Address) => Promise<Hex>;
    balance: (address: Address) => Promise<bigint>;
};

export type DetectionEvidence = {
    mode: DerivationId;
    address: Address;
    deployed: boolean;
    keyHashMatches: boolean;
    balance: bigint;
};

export type DiscoveryResult = {
    chosen: DerivationId | null;
    accounts: DetectionEvidence[];
    isNew: boolean;
    probed: DerivationId[];
};

/**
 * `address` resolves the counterfactual account address. It belongs to the same
 * injected surface as the three reads because a test must not need a node: the
 * factory lookup is a chain call like any other.
 */
export type ChainProbeSurface = ChainProbe & {
    address?: (pkHash: Hex, salt: Hex) => Promise<Address>;
};

async function readKeyHash(address: Address): Promise<Hex> {
    try {
        return await client.readContract({ address, abi: keyHashAbi, functionName: 'PK_HASH' });
    } catch {
        // No code at the address yet, so PK_HASH() reverts. Not a mismatch, just no key.
        return ZERO_HASH;
    }
}

export const DEFAULT_PROBE: ChainProbeSurface = {
    deployed: isDeployed,
    keyHash: readKeyHash,
    balance: async (address) =>
        client.readContract({ address: TOKEN, abi: erc20Abi, functionName: 'balanceOf', args: [address] }),
    address: accountAddress,
};

/**
 * Derive every registered mode for the phrase and read the chain for each, in
 * parallel. One deployed account whose on-chain `PK_HASH()` matches is the
 * ordinary case and resolves the mode; anything else is shown to the owner
 * rather than guessed (`docs/derivation.md`, discovery).
 */
export async function discoverModes(
    words: string[],
    options: {
        passphrase?: string;
        index?: number;
        probe?: ChainProbeSurface;
        specs?: readonly DerivationSpec[];
    } = {},
): Promise<DiscoveryResult> {
    const specs = options.specs ?? DERIVATIONS;
    const probe = options.probe ?? DEFAULT_PROBE;
    const resolve = probe.address ?? accountAddress;
    const index = options.index ?? 0;

    const candidates = await Promise.all(
        specs.map(async (spec) => {
            const derived = deriveForSpec(spec, words, options.passphrase, index);
            const address = await resolve(derived.pkHash, derived.salt);
            const [deployed, keyHash, balance] = await Promise.all([
                probe.deployed(address),
                probe.keyHash(address),
                probe.balance(address),
            ]);
            const keyHashMatches = deployed && keyHash.toLowerCase() === derived.pkHash.toLowerCase();

            if (deployed && !keyHashMatches) {
                // Cannot happen through the factory unless a salt collided.
                console.warn(`Account ${address} is deployed but its PK_HASH() is not ${derived.pkHash}.`);
            }

            const evidence: DetectionEvidence = { mode: spec.id, address, deployed, keyHashMatches, balance };

            return { evidence, conclusive: keyHashMatches, ours: keyHashMatches || (!deployed && balance > 0n) };
        }),
    );

    const accounts = candidates
        .filter((candidate) => candidate.ours)
        .map((candidate) => candidate.evidence)
        .sort((a, b) => Number(b.keyHashMatches) - Number(a.keyHashMatches));
    const conclusive = accounts.filter((account) => account.keyHashMatches).length;

    return {
        chosen: accounts.length === 1 && conclusive === 1 ? accounts[0].mode : null,
        accounts,
        isNew: accounts.length === 0,
        probed: specs.map((spec) => spec.id),
    };
}

/** Signs the router's pay digest with the ML-DSA key and returns abi.encode(pk, sig). */
export function signPayment(key: MlDsaKey, digest: Hex): Hex {
    return signDigest(key, digest);
}

export { hexToBytes, bytesToHex, FACTORY, RPC_URL };
