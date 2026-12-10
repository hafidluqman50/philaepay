import { createPublicClient, encodeFunctionData, http, type Address, type Hex } from 'viem';
import { accountExecute } from './api';
import { signDigest, hexToBytes } from './mldsa';

const RPC_URL_ENV = process.env.NEXT_PUBLIC_RPC_URL;
if (!RPC_URL_ENV) {
    throw new Error('NEXT_PUBLIC_RPC_URL is not set. It is required; there is no fallback.');
}
const RPC_URL: string = RPC_URL_ENV as string;


const REGISTRY_ENV = process.env.NEXT_PUBLIC_REGISTRY_ADDRESS;
if (!REGISTRY_ENV) {
    throw new Error('NEXT_PUBLIC_REGISTRY_ADDRESS is not set. It is required; there is no fallback.');
}
const REGISTRY: Address = REGISTRY_ENV as Address;


const client = createPublicClient({ transport: http(RPC_URL) });

const registryAbi = [
    {
        type: 'function',
        name: 'register',
        stateMutability: 'nonpayable',
        inputs: [
            { name: 'publicKeyHash', type: 'bytes32' },
            { name: 'metadataURI', type: 'string' },
            { name: 'defaultCategory', type: 'uint8' },
            { name: 'categoryMask', type: 'uint32' },
            { name: 'payout', type: 'address' },
        ],
        outputs: [{ name: 'merchantId', type: 'uint256' }],
    },
    {
        type: 'function',
        name: 'merchantCount',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ name: '', type: 'uint256' }],
    },
] as const;

const accountAbi = [
    {
        type: 'function',
        name: 'executeDigest',
        stateMutability: 'view',
        inputs: [
            { name: 'target', type: 'address' },
            { name: 'value', type: 'uint256' },
            { name: 'data', type: 'bytes' },
            { name: 'nonce', type: 'uint256' },
        ],
        outputs: [{ name: '', type: 'bytes32' }],
    },
] as const;

export type MerchantWallet = {
    address: string;
    pkHash: string;
    publicKey: string;
    secretKey: string;
};

/**
 * Registers a merchant from the merchant's own smart account. The registry sets
 * owner to msg.sender, so the owner is the ML-DSA account rather than an EOA, and
 * the payout defaults to that same account.
 */
export async function registerMerchant(
    wallet: MerchantWallet,
    input: { category: number; metadataURI: string; payout?: string },
): Promise<{ txHash: string; merchantId: number }> {
    const payout = (input.payout ?? wallet.address) as Address;
    const mask = (1 << input.category) >>> 0;

    const data = encodeFunctionData({
        abi: registryAbi,
        functionName: 'register',
        args: [wallet.pkHash as Hex, input.metadataURI, input.category, mask, payout],
    });

    const nonce = BigInt(Date.now());
    const digest = await client.readContract({
        address: wallet.address as Address,
        abi: accountAbi,
        functionName: 'executeDigest',
        args: [REGISTRY, 0n, data, nonce],
    });

    const signature = signDigest(
        { publicKey: hexToBytes(wallet.publicKey), secretKey: hexToBytes(wallet.secretKey) },
        digest,
    );

    const { txHash } = await accountExecute({
        target: REGISTRY,
        value: '0',
        data,
        nonce: nonce.toString(),
        signature,
    });

    const count = await client.readContract({
        address: REGISTRY,
        abi: registryAbi,
        functionName: 'merchantCount',
    });

    return { txHash, merchantId: Number(count) };
}

export { REGISTRY };
