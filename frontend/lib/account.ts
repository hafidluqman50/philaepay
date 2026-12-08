import { createPublicClient, http, keccak256, toBytes, type Address, type Hex } from 'viem';
import { english } from 'viem/accounts';
import { generateMnemonic, mnemonicToEntropy, validateMnemonic } from '@scure/bip39';
import { deriveKey, bytesToHex, hexToBytes, pkHashOf, signDigest, type MlDsaKey } from './mldsa';

const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? 'https://rpc-test.qday.info';
const FACTORY_ADDRESS = (process.env.NEXT_PUBLIC_FACTORY_ADDRESS ?? '0x734AcC20625451CA48b4D32ad08ff5aD2C85b049') as Address;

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

export type Wallet = {
    words: string[];
    key: MlDsaKey;
    publicKey: Hex;
    pkHash: Hex;
    salt: Hex;
    address: Address;
};

export function newMnemonic(): string[] {
    return generateMnemonic(english, 256).split(' ');
}

export function isMnemonicValid(words: string[]): boolean {
    return validateMnemonic(words.join(' ').trim().toLowerCase(), english);
}

export function walletFromEntropy(entropy: Uint8Array, salt: Hex, index = 0): Omit<Wallet, 'address'> {
    const key = deriveKey(entropy, index);

    return {
        words: [],
        key,
        publicKey: `0x${bytesToHex(key.publicKey)}` as Hex,
        pkHash: pkHashOf(key.publicKey),
        salt,
    };
}

export async function walletFromWords(words: string[], index = 0): Promise<Wallet> {
    const phrase = words.join(' ').trim().toLowerCase();
    const entropy = mnemonicToEntropy(phrase, english);
    const salt = saltFromPhrase(`${phrase}#${index}`);
    const short = walletFromEntropy(entropy, salt, index);
    const address = await accountAddress(short.pkHash, salt);

    return { ...short, words, address };
}

export function saltFromPhrase(phrase: string): Hex {
    return keccak256(toBytes(`philaepay/salt/v1:${phrase}`));
}

export async function accountAddress(pkHash: Hex, salt: Hex): Promise<Address> {
    return client.readContract({
        address: FACTORY_ADDRESS,
        abi: factoryAbi,
        functionName: 'accountAddress',
        args: [pkHash, salt],
    });
}

export async function isDeployed(address: Address): Promise<boolean> {
    const code = await client.getCode({ address });

    return Boolean(code && code !== '0x');
}

/** Signs the router's pay digest with the ML-DSA key and returns abi.encode(pk, sig). */
export function signPayment(key: MlDsaKey, digest: Hex): Hex {
    return signDigest(key, digest);
}

export { hexToBytes, bytesToHex, FACTORY_ADDRESS, RPC_URL };
