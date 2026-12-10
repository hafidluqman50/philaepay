import { createPublicClient, encodeAbiParameters, encodeFunctionData, http, keccak256, toBytes, type Address, type Hex } from 'viem';
import { getWalletSession } from './wallet';
import { hexToBytes, signDigest } from './mldsa';
import { accountExecute } from './api';
import type { GrantLimits, SessionGrantInput } from './types';

const ROUTER_ENV = process.env.NEXT_PUBLIC_ROUTER_ADDRESS;
if (!ROUTER_ENV) {
    throw new Error('NEXT_PUBLIC_ROUTER_ADDRESS is not set. It is required; there is no fallback.');
}
const ROUTER: Address = ROUTER_ENV as Address;

const TOKEN_ENV = process.env.NEXT_PUBLIC_TUSD8_ADDRESS;
if (!TOKEN_ENV) {
    throw new Error('NEXT_PUBLIC_TUSD8_ADDRESS is not set. It is required; there is no fallback.');
}
const TOKEN: Address = TOKEN_ENV as Address;

const RPC_URL_ENV = process.env.NEXT_PUBLIC_RPC_URL;
if (!RPC_URL_ENV) {
    throw new Error('NEXT_PUBLIC_RPC_URL is not set. It is required; there is no fallback.');
}
const RPC_URL: string = RPC_URL_ENV as string;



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

const SESSION_GRANT_COMPONENTS = [
    { name: 'account', type: 'address' },
    { name: 'key', type: 'bytes32' },
    { name: 'agentId', type: 'bytes32' },
    { name: 'perPaymentCap', type: 'uint128' },
    { name: 'dailyCap', type: 'uint128' },
    { name: 'totalCap', type: 'uint128' },
    { name: 'categoryMask', type: 'uint32' },
    { name: 'expiresAt', type: 'uint64' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint64' },
    { name: 'merchantIdsHash', type: 'bytes32' },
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
    {
        type: 'function',
        name: 'sessionGrantDigest',
        stateMutability: 'view',
        inputs: [{ name: 'grant', type: 'tuple', components: SESSION_GRANT_COMPONENTS }],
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
        address: ROUTER,
        abi: routerAbi,
        functionName: 'receiptDigestFor',
        args: [draft],
    });

    const paymentWithDigest = { ...draft, receiptDigest } as const;
    const digest = await client.readContract({
        address: ROUTER,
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
        address: TOKEN,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [session.address as Address, ROUTER],
    });

    if (current >= amount) {
        return;
    }

    const data = encodeFunctionData({
        abi: erc20Abi,
        functionName: 'approve',
        args: [ROUTER, amount],
    });
    const nonce = BigInt(Date.now());
    const digest = await client.readContract({
        address: session.address as Address,
        abi: accountAbi,
        functionName: 'executeDigest',
        args: [TOKEN, 0n, data, nonce],
    });
    const signature = signDigest(
        { publicKey: hexToBytes(session.publicKey), secretKey: hexToBytes(session.secretKey) },
        digest,
    );

    await accountExecute({
        target: TOKEN,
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
/**
 * The router pulls tUSD8 with transferFrom, so the account must approve it once.
 * Without this a first payment reverts with InsufficientAllowance, which reads
 * like a signing bug but is only a missing allowance.
 */
export async function ensureRouterAllowance(amount: number): Promise<void> {
    const session = getWalletSession();
    if (!session) {
        throw new Error('Unlock the wallet first.');
    }

    const allowance = await client.readContract({
        address: TOKEN,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [session.address as Address, ROUTER],
    });
    if (allowance >= BigInt(amount)) {
        return;
    }

    const data = encodeFunctionData({
        abi: erc20Abi,
        functionName: 'approve',
        args: [ROUTER, 2n ** 255n],
    });
    const nonce = BigInt(Date.now());
    const digest = await client.readContract({
        address: session.address as Address,
        abi: accountAbi,
        functionName: 'executeDigest',
        args: [TOKEN, 0n, data, nonce],
    });
    const signature = signDigest(
        { publicKey: hexToBytes(session.publicKey), secretKey: hexToBytes(session.secretKey) },
        digest,
    );
    await accountExecute({ target: TOKEN, value: '0', data, nonce: nonce.toString(), signature });
}

export async function sendTransfer(to: string, amount: number): Promise<{ txHash: string; id: number }> {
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
        args: [TOKEN, 0n, data, nonce],
    });
    const signature = signDigest(
        { publicKey: hexToBytes(session.publicKey), secretKey: hexToBytes(session.secretKey) },
        digest,
    );

    const { txHash, id } = await accountExecute({
        target: TOKEN,
        value: '0',
        data,
        nonce: nonce.toString(),
        signature,
    });

    return { txHash, id };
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
        address: ROUTER,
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

/**
 * The grant digest and its signature, produced like the revoke: the router
 * supplies the digest, the device signs it with the owner's ML-DSA key, and the
 * server only relays `setSessionBySig` (0010 §3.2). The caps, the merchant
 * allowlist and the expiry the owner sees are the ones inside the signature.
 */
export async function signSessionGrant(limits: GrantLimits, agentKeyHash: string): Promise<SessionGrantInput> {
    const session = getWalletSession();
    if (!session) {
        throw new Error('Unlock the wallet first: granting needs your signature on this device.');
    }

    const nonce = BigInt(Date.now());
    const deadline = Math.floor(Date.now() / 1000) + 600;
    const expiresAt = Math.floor(new Date(limits.expiresAt).getTime() / 1000);
    const merchantIds = limits.merchantIds.map((id) => BigInt(id));

    // The router hashes the merchant array itself, so the device sends the same
    // hash it signs.
    const merchantIdsHash = keccak256(encodeAbiParameters([{ type: 'uint256[]' }], [merchantIds]));

    const grant = {
        account: session.address as Address,
        key: agentKeyHash as Hex,
        agentId: agentKeyHash as Hex,
        perPaymentCap: BigInt(limits.perPaymentCap),
        dailyCap: BigInt(limits.dailyCap),
        totalCap: BigInt(limits.totalCap),
        categoryMask: limits.categoryMask,
        expiresAt: BigInt(expiresAt),
        nonce,
        deadline: BigInt(deadline),
        merchantIdsHash,
    } as const;

    const digest = await client.readContract({
        address: ROUTER,
        abi: routerAbi,
        functionName: 'sessionGrantDigest',
        args: [grant],
    });

    const signature = signDigest(
        { publicKey: hexToBytes(session.publicKey), secretKey: hexToBytes(session.secretKey) },
        digest,
    );

    return {
        key: agentKeyHash,
        agentId: agentKeyHash,
        perPaymentCap: limits.perPaymentCap,
        dailyCap: limits.dailyCap,
        totalCap: limits.totalCap,
        categoryMask: limits.categoryMask,
        expiresAt,
        nonce: nonce.toString(),
        deadline,
        merchantIds: limits.merchantIds,
        signature,
    };
}

export { ROUTER, TOKEN, erc20Abi };