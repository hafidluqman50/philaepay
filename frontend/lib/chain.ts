import { createPublicClient, http, keccak256, toBytes, type Address, type Hex } from 'viem';
import { getWalletSession, setWalletSession } from './wallet';
import { openVault } from './vault';
import { hexToBytes, signDigest } from './mldsa';

const ROUTER_ADDRESS = (process.env.NEXT_PUBLIC_ROUTER_ADDRESS ?? '0xf8db2c7da10482612ebb3f1938a802d3b1e642f8') as Address;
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

export async function signMerchantPayment(payment: MerchantPayment, password?: string): Promise<RelayPayment> {
    let session = getWalletSession();
    if (!session && password) {
        const vault = await openVault(password);
        if (!vault) {
            throw new Error('Wrong device password.');
        }
        session = { secretKey: vault.secretKey, publicKey: vault.publicKey, pkHash: vault.pkHash, address: vault.address };
        setWalletSession(session);
    }
    if (!session) {
        throw new Error('Enter your device password to unlock this wallet.');
    }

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

export { ROUTER_ADDRESS };
