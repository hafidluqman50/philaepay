import { createPublicClient, encodeAbiParameters, http, keccak256, parseSignature, toBytes, zeroHash, type Address, type Hex } from 'viem';
import { mnemonicToAccount } from 'viem/accounts';
import { getWalletSession, setWalletSession } from './wallet';
import { openVault } from './vault';

const CHAIN_ID = 44005;
const ROUTER_ADDRESS = (process.env.NEXT_PUBLIC_ROUTER_ADDRESS ?? '0x2f7C954d203AB7A942402b50A2cd9Ef2AAd081cF') as Address;
const TOKEN_ADDRESS = (process.env.NEXT_PUBLIC_TUSD8_ADDRESS ?? '0x456569838f1d43009A91ebA4263147Afd7233483') as Address;
const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? 'https://rpc-test.qday.info';

const client = createPublicClient({ transport: http(RPC_URL) });
const tokenAbi = [{
    type: 'function',
    name: 'nonces',
    stateMutability: 'view',
    inputs: [{ name: 'owner', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
}] as const;

const RECEIPT_TYPEHASH = keccak256(toBytes('PhilaePay.Receipt.v1(uint256 chainId,address router,uint256 merchantId,address account,address to,uint256 amount,uint8 category,bytes32 itemsHash,uint64 issuedAt)'));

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
    signature: string;
    permitValue: string;
    permitDeadline: number;
    permitV: number;
    permitR: string;
    permitS: string;
};

export async function signMerchantPayment(payment: MerchantPayment, password?: string, expectedAccount?: string): Promise<RelayPayment> {
    let session = getWalletSession();
    if (!session && password) {
        const vault = await openVault(password);
        if (!vault) {
            throw new Error('Wrong device password.');
        }
        session = { words: vault.words, password, address: vault.address, accountIndex: vault.accountIndex, addressIndex: vault.addressIndex };
        setWalletSession(session);
    }
    if (!session) {
        throw new Error('Enter your device password to unlock this wallet.');
    }
    if (expectedAccount && session.address.toLowerCase() !== expectedAccount.toLowerCase()) {
        throw new Error('That password unlocks a different account.');
    }
    const account = mnemonicToAccount(session.words.join(' '), {
        accountIndex: session.accountIndex,
        addressIndex: session.addressIndex,
    });
    if (account.address.toLowerCase() !== session.address.toLowerCase()) {
        throw new Error('The unlocked wallet does not match this account.');
    }

    const permitNonce = await client.readContract({
        address: TOKEN_ADDRESS,
        abi: tokenAbi,
        functionName: 'nonces',
        args: [account.address],
    });
    const issuedAt = BigInt(Math.floor(Date.now() / 1000));
    const deadline = issuedAt + BigInt(900);
    const permitDeadline = issuedAt + BigInt(900);
    const amount = BigInt(payment.amount);
    const merchantId = BigInt(payment.merchantId);
    const nonce = BigInt(Date.now()) * BigInt(1000) + BigInt(Math.floor(Math.random() * 1000));
    const to = payment.to as Address;
    const itemsHash = keccak256(toBytes(`items:${payment.merchantId}:${payment.to}:${payment.amount}:${issuedAt}`));
    const receiptDigest = keccak256(encodeAbiParameters(
        [
            { type: 'bytes32' },
            { type: 'uint256' },
            { type: 'address' },
            { type: 'uint256' },
            { type: 'address' },
            { type: 'address' },
            { type: 'uint256' },
            { type: 'uint8' },
            { type: 'bytes32' },
            { type: 'uint64' },
        ],
        [RECEIPT_TYPEHASH, BigInt(CHAIN_ID), ROUTER_ADDRESS, merchantId, account.address, to, amount, payment.category, itemsHash, issuedAt],
    ));

    const signature = await account.signTypedData({
        domain: { name: 'PhilaePay', version: '1', chainId: CHAIN_ID, verifyingContract: ROUTER_ADDRESS },
        types: {
            Pay: [
                { name: 'account', type: 'address' },
                { name: 'signer', type: 'address' },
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
            ],
        },
        primaryType: 'Pay',
        message: {
            account: account.address,
            signer: account.address,
            merchantId,
            to,
            amount,
            category: payment.category,
            itemsHash,
            issuedAt,
            receiptDigest,
            decisionHash: zeroHash,
            nonce,
            deadline,
        },
    });

    const permitSignature = await account.signTypedData({
        domain: { name: 'tUSD8', version: '2', chainId: CHAIN_ID, verifyingContract: TOKEN_ADDRESS },
        types: {
            Permit: [
                { name: 'owner', type: 'address' },
                { name: 'spender', type: 'address' },
                { name: 'value', type: 'uint256' },
                { name: 'nonce', type: 'uint256' },
                { name: 'deadline', type: 'uint256' },
            ],
        },
        primaryType: 'Permit',
        message: {
            owner: account.address,
            spender: ROUTER_ADDRESS,
            value: amount,
            nonce: permitNonce,
            deadline: permitDeadline,
        },
    });
    const parsed = parseSignature(permitSignature);

    return {
        merchantId: payment.merchantId,
        to: payment.to,
        amount: payment.amount,
        category: payment.category,
        itemsHash,
        issuedAt: Number(issuedAt),
        receiptDigest,
        decisionHash: zeroHash,
        nonce: nonce.toString(),
        deadline: Number(deadline),
        signature,
        permitValue: amount.toString(),
        permitDeadline: Number(permitDeadline),
        permitV: Number(parsed.v),
        permitR: parsed.r as Hex,
        permitS: parsed.s as Hex,
    };
}
