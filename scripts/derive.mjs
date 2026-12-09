#!/usr/bin/env node
/**
 * PhilaePay seed derivation helper — the published vectors, reproducible from a
 * shell. Implements exactly the formulas in docs/derivation.md.
 *
 *   node scripts/derive.mjs --mode <legacy|bip39> --phrase "<12 or 24 words>"
 *                           [--passphrase <text>] [--index <n>]
 *                           [--print <bip39Seed|entropy|seed32|pkHash|salt|address|all>]
 *                           [--rpc <url>] [--offline]
 *
 * Prints one `key<TAB>0x…` line per value. `address` is resolved through the
 * public RPC by default and omitted with --offline.
 *
 * This needs the frontend dependencies: run `pnpm install` once in frontend/.
 * There is no build step, and nothing below re-implements a primitive: the HKDF,
 * SHA-256, keccak and ML-DSA-65 come from the same packages the app uses, and
 * the BIP39 seed uses node:crypto's PBKDF2 with the parameters of BIP39.
 */

import { pbkdf2Sync } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const NODE_MODULES = join(ROOT, 'frontend', 'node_modules');

const RPC_URL = 'https://rpc-test.qday.info';
const FACTORY_ADDRESS = '0x734AcC20625451CA48b4D32ad08ff5aD2C85b049';

const DOMAIN_LEGACY = 'philaepay/mldsa65/v1';
const DOMAIN_BIP39 = 'philaepay/mldsa65/bip39/v1';
const SALT_TAG_LEGACY = 'philaepay/salt/v1';
const SALT_TAG_BIP39 = 'philaepay/salt/bip39/v1';

const USAGE = `Usage: node scripts/derive.mjs --mode <legacy|bip39> --phrase "<12 or 24 words>"
                              [--passphrase <text>] [--index <n>]
                              [--print <bip39Seed|entropy|seed32|pkHash|salt|address|all>]
                              [--rpc <url>] [--offline]`;

function fail(message) {
    process.stderr.write(`${message}\n`);
    process.exit(1);
}

function parseArgs(argv) {
    const options = {
        mode: '',
        phrase: '',
        passphrase: undefined,
        index: 0,
        print: 'all',
        rpc: RPC_URL,
        offline: false,
    };

    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        const next = () => {
            const value = argv[i + 1];
            if (value === undefined) {
                fail(`Missing value for ${arg}\n\n${USAGE}`);
            }
            i += 1;
            return value;
        };
        switch (arg) {
            case '--mode':
                options.mode = next();
                break;
            case '--phrase':
                options.phrase = next();
                break;
            case '--passphrase':
                options.passphrase = next();
                break;
            case '--index':
                options.index = Number(next());
                break;
            case '--print':
                options.print = next();
                break;
            case '--rpc':
                options.rpc = next();
                break;
            case '--offline':
                options.offline = true;
                break;
            case '--help':
            case '-h':
                process.stdout.write(`${USAGE}\n`);
                process.exit(0);
                break;
            default:
                fail(`Unknown argument: ${arg}\n\n${USAGE}`);
        }
    }

    if (options.mode !== 'legacy' && options.mode !== 'bip39') {
        fail(`--mode must be legacy or bip39\n\n${USAGE}`);
    }
    if (!options.phrase.trim()) {
        fail(`--phrase is required\n\n${USAGE}`);
    }
    if (!Number.isInteger(options.index) || options.index < 0) {
        fail('--index must be a non-negative integer');
    }

    return options;
}

async function loadModules() {
    const required = [
        '@noble/hashes/hkdf.js',
        '@noble/hashes/sha2.js',
        '@noble/hashes/sha3.js',
        '@noble/post-quantum/ml-dsa.js',
        '@scure/bip39/index.js',
        '@scure/bip39/wordlists/english.js',
    ];
    const missing = required.filter((name) => !existsSync(join(NODE_MODULES, name)));
    if (missing.length > 0) {
        fail(
            `Missing frontend dependencies (${missing.join(', ')}).\n` +
                'Run `pnpm install` in frontend/ once, then run this again.',
        );
    }

    const load = (name) => import(new URL(`../frontend/node_modules/${name}`, import.meta.url).href);

    return {
        hkdf: (await load('@noble/hashes/hkdf.js')).hkdf,
        sha256: (await load('@noble/hashes/sha2.js')).sha256,
        keccak_256: (await load('@noble/hashes/sha3.js')).keccak_256,
        ml_dsa65: (await load('@noble/post-quantum/ml-dsa.js')).ml_dsa65,
        mnemonicToEntropy: (await load('@scure/bip39/index.js')).mnemonicToEntropy,
        wordlist: (await load('@scure/bip39/wordlists/english.js')).wordlist,
    };
}

function toHex(bytes) {
    return `0x${Buffer.from(bytes).toString('hex')}`;
}

function utf8(text) {
    return new TextEncoder().encode(text);
}

function info(domain, index) {
    return index === 0 ? domain : `${domain}:${index}`;
}

/** BIP39 seed: PBKDF2-HMAC-SHA512, NFKD on both inputs, c = 2048, dkLen = 64. */
function bip39Seed(phrase, passphrase = '') {
    return pbkdf2Sync(
        Buffer.from(phrase.normalize('NFKD'), 'utf8'),
        Buffer.from(`mnemonic${passphrase}`.normalize('NFKD'), 'utf8'),
        2048,
        64,
        'sha512',
    );
}

/** EIP-55, so the printed address is exactly what the app shows. */
function toChecksumAddress(address, keccak_256) {
    const body = address.toLowerCase().replace(/^0x/, '');
    const hash = Buffer.from(keccak_256(utf8(body))).toString('hex');
    let out = '0x';
    for (let i = 0; i < body.length; i += 1) {
        out += Number.parseInt(hash[i], 16) >= 8 ? body[i].toUpperCase() : body[i];
    }
    return out;
}

async function accountAddress(pkHash, salt, rpc, keccak_256) {
    const selector = Buffer.from(keccak_256(utf8('accountAddress(bytes32,bytes32)'))).toString('hex').slice(0, 8);
    const data = `0x${selector}${pkHash.slice(2)}${salt.slice(2)}`;
    const response = await fetch(rpc, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'eth_call',
            params: [{ to: FACTORY_ADDRESS, data }, 'latest'],
        }),
    });
    if (!response.ok) {
        throw new Error(`RPC responded ${response.status} ${response.statusText}`);
    }
    const body = await response.json();
    if (body.error) {
        throw new Error(`RPC error: ${body.error.message ?? JSON.stringify(body.error)}`);
    }
    const result = body.result;
    if (typeof result !== 'string' || result.length < 42) {
        throw new Error(`Unexpected eth_call result: ${String(result)}`);
    }
    return toChecksumAddress(`0x${result.slice(-40)}`, keccak_256);
}

const options = parseArgs(process.argv.slice(2));
const phrase = options.phrase.trim().split(/\s+/).filter(Boolean).join(' ').toLowerCase();
const words = phrase.split(' ');

if (words.length !== 12 && words.length !== 24) {
    fail(`The phrase must be 12 or 24 words, got ${words.length}.`);
}

const { hkdf, sha256, keccak_256, ml_dsa65, mnemonicToEntropy, wordlist } = await loadModules();

// The import page enforces the BIP39 checksum before anything is derived, so the
// same gate applies here for both modes.
try {
    mnemonicToEntropy(phrase, wordlist);
} catch {
    fail('These words are not a valid BIP39 phrase. Check the spelling and the order.');
}

const legacy = options.mode === 'legacy';
const domain = legacy ? DOMAIN_LEGACY : DOMAIN_BIP39;
const saltTag = legacy ? SALT_TAG_LEGACY : SALT_TAG_BIP39;
const ikm = legacy ? Buffer.from(mnemonicToEntropy(phrase, wordlist)) : bip39Seed(phrase, options.passphrase ?? '');
const seed32 = hkdf(sha256, ikm, new Uint8Array(0), utf8(info(domain, options.index)), 32);
const key = ml_dsa65.keygen(seed32);
const pkHash = toHex(keccak_256(key.publicKey));
const salt = toHex(keccak_256(utf8(`${saltTag}:${phrase}#${options.index}`)));

const values = {
    entropy: legacy ? toHex(ikm) : undefined,
    bip39Seed: legacy ? undefined : toHex(ikm),
    seed32: toHex(seed32),
    pkHash,
    salt,
};

if (options.print !== 'all' && options.print !== 'address' && values[options.print] === undefined) {
    fail(`--print ${options.print} is not defined for --mode ${options.mode}`);
}

let address;
if (!options.offline) {
    try {
        address = await accountAddress(pkHash, salt, options.rpc, keccak_256);
    } catch (reason) {
        fail(`Could not resolve the address through ${options.rpc}: ${reason instanceof Error ? reason.message : reason}`);
    }
}

const order = ['entropy', 'bip39Seed', 'seed32', 'pkHash', 'salt', 'address'];
for (const name of order) {
    const value = name === 'address' ? address : values[name];
    if (value === undefined) {
        continue;
    }
    if (options.print !== 'all' && options.print !== name) {
        continue;
    }
    process.stdout.write(`${name.padEnd(9)} ${value}\n`);
}
