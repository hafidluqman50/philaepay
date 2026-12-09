import { createPublicClient, encodeFunctionData, http, keccak256, toBytes, type Address, type Hex } from 'viem';
import { getWalletSession } from './wallet';
import { hexToBytes, signDigest } from './mldsa';
import { accountExecute } from './api';

const ROUTER_ADDRESS = (process.env.NEXT_PUBLIC_ROUTER_ADDRESS ?? '0xf8db2c7da10482612ebb3f1938a802d3b1e642f8') as Address;
const TOKEN_ADDRESS = (process.env.NEXT_PUBLIC_TUSD8_ADDRESS ?? '0x456569838f1d43009A91ebA4263147Afd7233483') as Address;
const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? 'https://rpc-test.qday.info';

const client = createPublicClient({ transport: http(RPC_URL) });

const PAY_COMPONENTS = [
    { name: 'account', type: 'address' },
    { name: 'signer', type: 'bytes32' },
    { name: 'merchantId', type: 'uint256' },
    { name: 'to', type: 'address' },
    { name: 'amount', type: 'uint256' },
    { name: 'category', type: 'uint8' },
    { name: 'itemsHash', type: 'bytes32' },
    { name: 'issuedAt', type: 'uint64' },
    { name: 'receiptDigest', type: 'bytes32' },
    { name: 'decisionHash', type: 'bytes32' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint64' },
] as const;

const erc20Abi = [
    {
        type: 'function',
        name: 'balanceOf',
        stateMutability: 'view',
        inputs: [{ name: 'account', type: 'address' }],
        outputs: [{ name: '', type: 'uint256' }],
    },
    {
        type: 'function',
        name: 'allowance',
        stateMutability: 'view',
        inputs: [
            { name: 'owner', type: 'address' },
            { name: 'spender', type: 'address' },
        ],
        outputs: [{ name: '', type: 'uint256' }],
    },
    {
        type: 'function',
        name: 'approve',
        stateMutability: 'nonpayable',
        inputs: [
            { name: 'spender', type: 'address' },
            { name: 'amount', type: 'uint256' },
        ],
        outputs: [{ name: '', type: 'bool' }],
    },
    {
        type: 'function',
        name: 'transfer',
        stateMutability: 'nonpayable',
        inputs: [
            { name: 'to', type: 'address' },
            { name: 'amount', type: 'uint256' },
        ],
        outputs: [{ name: '', type: 'bool' }],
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

const routerAbi = [
    {
        type: 'function',
        name: 'receiptDigestFor',
        stateMutability: 'view',
        inputs: [{ name: 'payment', type: 'tuple', components: PAY_COMPONENTS }],
        outputs: [{ name: '', type: 'bytes32' }],
    },
    {
        type: 'function',
        name: 'payDigest',
        stateMutability: 'view',
        inputs: [{ name: 'payment', type: 'tuple', components: PAY_COMPONENTS }],
        outputs: [{ name: '', type: 'bytes32' }],
    },
    {
        type: 'function',
        name: 'sessionRevokeDigest',
        stateMutability: 'view',
        inputs: [
            {
                name: 'revoke',
                type: 'tuple',
                components: [
                    { name: 'account', type: 'address' },
                    { name: 'key', type: 'bytes32' },
                    { name: 'nonce', type: 'uint256' },
                    { name: 'deadline', type: 'uint64' },
                ],
            },
        ],
        outputs: [{ name: '', type: 'bytes32' }],
    },
] as const;

export type MerchantPayment = {
    merchantId: number;
    to: string;
    amount: number;
    category: number;
};

export type RelayPayment = {
    merchantId: number;
    to: string;
    amount: number;
    category: number;
    itemsHash: string;
    issuedAt: number;
    receiptDigest: string;
    decisionHash: string;
    nonce: string;
    deadline: number;
    signer: string;
    signature: string;
};

export async function signMerchantPayment(payment: MerchantPayment): Promise<RelayPayment> {
    const session = getWalletSession();
    if (!session) {
        throw new Error('Unlock the wallet first.');
    }

    // The router pulls funds with transferFrom, so the account must approve it
    // first. A contract account cannot sign an EIP-2612 permit, so the approval
    // is an account-authorized `execute` call.
    await ensureAllowance(session, BigInt(payment.amount));

    const issuedAt = Math.floor(Date.now() / 1000);
    const draft = {
        account: session.address as Address,
        signer: session.pkHash as Hex,
        merchantId: BigInt(payment.merchantId),
        to: payment.to as Address,
        amount: BigInt(payment.amount),
        category: payment.category,
        itemsHash: keccak256(toBytes(`items:${payment.merchantId}:${payment.to}:${payment.amount}:${issuedAt}`)),
        issuedAt: BigInt(issuedAt),
        receiptDigest: `0x${'00'.repeat(32)}` as Hex,
        decisionHash: `0x${'00'.repeat(32)}` as Hex,
        nonce: BigInt(issuedAt) * 1000n + BigInt(Math.floor(Math.random() * 1000)),
        deadline: BigInt(issuedAt + 900),
    } as const;

    // The digest comes from the contract itself, so the client never re-implements
    // the type hashes and cannot drift from what the router verifies.
    const receiptDigest = await client.readContract({
        address: ROUTER_ADDRESS,
        abi: routerAbi,
        functionName: 'receiptDigestFor',
        args: [draft],
    });

    const paymentWithDigest = { ...draft, receiptDigest } as const;
    const digest = await client.readContract({
        address: ROUTER_ADDRESS,
        abi: routerAbi,
        functionName: 'payDigest',
        args: [paymentWithDigest],
    });

    const signature = signDigest(
        { publicKey: hexToBytes(session.publicKey), secretKey: hexToBytes(session.secretKey) },
        digest,
    );

    return {
        merchantId: payment.merchantId,
        to: payment.to,
        amount: payment.amount,
        category: payment.category,
        itemsHash: paymentWithDigest.itemsHash,
        issuedAt,
        receiptDigest,
        decisionHash: paymentWithDigest.decisionHash,
        nonce: paymentWithDigest.nonce.toString(),
        deadline: Number(paymentWithDigest.deadline),
        signer: session.pkHash,
        signature,
    };
}

async function ensureAllowance(
    session: { address: string; publicKey: string; secretKey: string; pkHash: string },
    amount: bigint,
): Promise<void> {
    const current = await client.readContract({
        address: TOKEN_ADDRESS,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [session.address as Address, ROUTER_ADDRESS],
    });

    if (current >= amount) {
        return;
    }

    const data = encodeFunctionData({
        abi: erc20Abi,
        functionName: 'approve',
        args: [ROUTER_ADDRESS, amount],
    });
    const nonce = BigInt(Date.now());
    const digest = await client.readContract({
        address: session.address as Address,
        abi: accountAbi,
        functionName: 'executeDigest',
        args: [TOKEN_ADDRESS, 0n, data, nonce],
    });
    const signature = signDigest(
        { publicKey: hexToBytes(session.publicKey), secretKey: hexToBytes(session.secretKey) },
        digest,
    );

    await accountExecute({
        target: TOKEN_ADDRESS,
        value: '0',
        data,
        nonce: nonce.toString(),
        signature,
    });
}

/**
 * A plain transfer: the account authorizes a token transfer directly with its
 * ML-DSA key. No merchant and no receipt, but real funds move.
 */
export async function sendTransfer(to: string, amount: number): Promise<{ txHash: string }> {
    const session = getWalletSession();
    if (!session) {
        throw new Error('Unlock the wallet first.');
    }

    const data = encodeFunctionData({
        abi: erc20Abi,
        functionName: 'transfer',
        args: [to as Address, BigInt(amount)],
    });
    const nonce = BigInt(Date.now());
    const digest = await client.readContract({
        address: session.address as Address,
        abi: accountAbi,
        functionName: 'executeDigest',
        args: [TOKEN_ADDRESS, 0n, data, nonce],
    });
    const signature = signDigest(
        { publicKey: hexToBytes(session.publicKey), secretKey: hexToBytes(session.secretKey) },
        digest,
    );

    const { txHash } = await accountExecute({
        target: TOKEN_ADDRESS,
        value: '0',
        data,
        nonce: nonce.toString(),
        signature,
    });

    return { txHash };
}


/**
 * The revoke digest and its signature are produced exactly like a payment: the
 * digest comes from the contract, and the device signs it with the owner's
 * ML-DSA key. The server only relays.
 */
export async function signSessionRevoke(key: string): Promise<{ key: string; nonce: string; deadline: number; signature: string }> {
    const session = getWalletSession();
    if (!session) {
        throw new Error('Unlock the wallet first: revoking needs your signature on this device.');
    }

    const nonce = BigInt(Date.now());
    const deadline = Math.floor(Date.now() / 1000) + 600;

    const digest = await client.readContract({
        address: ROUTER_ADDRESS,
        abi: routerAbi,
        functionName: 'sessionRevokeDigest',
        args: [{ account: session.address as Address, key: key as `0x${string}`, nonce, deadline: BigInt(deadline) }],
    });

    const signature = signDigest(
        { publicKey: hexToBytes(session.publicKey), secretKey: hexToBytes(session.secretKey) },
        digest,
    );

    return { key, nonce: nonce.toString(), deadline, signature };
}

export { ROUTER_ADDRESS, TOKEN_ADDRESS, erc20Abi };
