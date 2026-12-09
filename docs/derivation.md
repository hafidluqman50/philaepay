# PhilaePay — Seed Derivation

| | |
|---|---|
| **Version** | 1.0 |
| **Status** | Published |
| **Date** | 2026-12-08 |
| **Normative for** | `frontend/lib/derivation.ts`, `frontend/lib/mldsa.ts`, `scripts/derive.mjs` |

This document is the specification. `frontend/lib/derivation.ts` implements it, `frontend/lib/vectors.test.ts`
parses the vector tables below and fails if the code and this file disagree, and `scripts/derive.mjs`
reproduces every number here from a shell.

**The honest claim.** The standard mode removes the passphrase defect and makes the account derivable
from a published formula; it does **not** yet make the account openable by any wallet that exists today.

**Neither mode is a ratified BIP.** `legacy` is a PhilaePay-only construction frozen for the lifetime of
the accounts that already use it. `bip39` reuses the standard BIP39 seed but the seed → ML-DSA-65 step
and the domain strings are PhilaePay's own; no BIP defines them, and no shipping wallet implements them.
The proposals that do exist (`ml-dsa-bip39`, path `m/8865'/…`; ZKNox `PQBIP39`, path `m/44'/9003'/…`)
are drafts, not standards, and neither is implemented here.

## 1. Two modes, one phrase

| | `legacy` | `bip39` (standard) |
|---|---|---|
| Input to the KDF | BIP39 **entropy** (16 or 32 bytes) | BIP39 **seed** (64 bytes) |
| Passphrase | ignored | honoured |
| KDF to 32 bytes | HKDF-SHA256, salt = empty | HKDF-SHA256, salt = empty |
| HKDF info, index 0 | `philaepay/mldsa65/v1` | `philaepay/mldsa65/bip39/v1` |
| HKDF info, index n > 0 | `philaepay/mldsa65/v1:<n>` | `philaepay/mldsa65/bip39/v1:<n>` |
| Salt tag | `philaepay/salt/v1` | `philaepay/salt/bip39/v1` |
| Status | frozen | current default for new wallets |

Both are registry entries in `DERIVATIONS` (`frontend/lib/derivation.ts`), in probe order `bip39`, `legacy`.
Adding a mode is a new entry with its own `seed32` and `saltTag` plus a vector in this file — the phrase
walk, the vault format, the address computation and every existing account stay untouched.

## 2. Normalisation

Both modes consume the same normalised phrase string:

```text
phrase = words.join(' ').trim().toLowerCase()
```

Single spaces, lowercase, no other rewriting. Accepted lengths are 12 and 24 words; the BIP39 checksum is
enforced by the caller before derivation (the import screen and `scripts/derive.mjs` both do it).

## 3. Legacy mode (frozen — must not change)

```text
entropy = mnemonicToEntropy(phrase, english)                       // 16 or 32 bytes; checksum enforced
info    = index == 0 ? 'philaepay/mldsa65/v1' : 'philaepay/mldsa65/v1:' + index
seed32  = HKDF-SHA256(ikm = entropy, salt = empty, info = UTF8(info), L = 32)
pkHash  = keccak256(ML-DSA-65.keygen(seed32).publicKey)
salt    = keccak256(UTF8('philaepay/salt/v1:' + phrase + '#' + index))
address = PhilaeAccountFactory.accountAddress(pkHash, salt)
```

The index-0 omission of the `:<index>` suffix in `info` is a legacy quirk, preserved exactly.

## 4. Standard mode (`bip39`)

```text
seed64  = PBKDF2-HMAC-SHA512(NFKD(phrase), NFKD('mnemonic' + passphrase), 2048, 64)
info    = index == 0 ? 'philaepay/mldsa65/bip39/v1' : 'philaepay/mldsa65/bip39/v1:' + index
seed32  = HKDF-SHA256(ikm = seed64, salt = empty, info = UTF8(info), L = 32)
pkHash  = keccak256(ML-DSA-65.keygen(seed32).publicKey)
salt    = keccak256(UTF8('philaepay/salt/bip39/v1:' + phrase + '#' + index))
address = PhilaeAccountFactory.accountAddress(pkHash, salt)
```

`seed64` is exactly the BIP39 seed (`@scure/bip39` `mnemonicToSeedSync` applies NFKD to both inputs and
calls PBKDF2-HMAC-SHA512 with `c = 2048, dkLen = 64`). The 32-byte HKDF output is the ML-DSA seed because
FIPS 204 keygen takes a 32-byte seed (`ml_dsa65.lengths.seed === 32`). The standard mode copies the
index-0 info quirk so both modes obey one rule, not two.

## 5. Domain separation

- The salt is not key material: it only spreads addresses. Both modes therefore include the phrase but
  never the passphrase.
- The salt tag differs per mode (`/salt/v1` vs `/salt/bip39/v1`) so one phrase cannot produce the same
  salt under two schemes. The `pkHash` would differ anyway; the tag makes the separation legible in the
  salt itself.
- The info string carries the mode name, so a 32-byte seed that happens to collide across modes still
  produces different ML-DSA keys.
- The standard mode is built on the BIP39 **seed**, not the entropy, because the seed is the one part every
  BIP39 wallet already agrees on. Whatever a future wallet picks for seed → ML-DSA, it starts from the same
  64 bytes, so our mode and its mode are two deterministic functions of one phrase.
- The address is `CREATE2(factory, keccak256(pkHash, salt), creationCode(pkHash))`, so once key and salt
  tag are known the address depends on nothing about which app computed it.

## 6. Vectors

Addresses are checksummed (EIP-55). `entropy`, `bip39Seed`, `seed32`, `pkHash` and `salt` are the
intermediates of §3 and §4, in order, so every step can be checked separately.

### V-1 — `legacy`, 12 words, index 0

```text
mode:        legacy
phrase:      abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about
index:       0
entropy:     0x00000000000000000000000000000000
seed32:      0x3682f88a772e7b5406416be2c24ac02c512af490faa64871e9b6b5e26f3914b7
pkHash:      0x346a7d51a8a1762c2093ec877b930966ff9e8b9498a3fd061ba6ae164729071c
salt:        0x8d9378b26f93d18ee0546cb01e19cf16d61308391f9a37ac177f03d0442aa5d4
address:     0x56170Ee04C10E7bB7Efc409Fe3B63e91A8C9c577
```

### V-2 — `legacy`, 12 words, index 1 (the `:<index>` info suffix)

```text
mode:        legacy
phrase:      abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about
index:       1
entropy:     0x00000000000000000000000000000000
seed32:      0x16d34b46216d5c8c6a373466913ec22e8dc25de14b54954736fcb28497916882
pkHash:      0x2ba4e1727cadabe7132fa76b3208abe8725641975a0eeb1edef28f1318a877a5
salt:        0xe8715943abc55c6cbaeef6849fab63e368bb389f22aa7ffa5f856c1a6b76b477
address:     0x90Fe13CC1959255DA59aca1ACF23D20C871eA1D2
```

### V-3 — `legacy`, 24 words, index 0

```text
mode:        legacy
phrase:      abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon art
index:       0
entropy:     0x0000000000000000000000000000000000000000000000000000000000000000
seed32:      0x5b9c4b9c5612506b20e7c6fa5566fc65a31a67bf2dfa04522d66fdf24fb3c5ff
pkHash:      0x8682e90811f7249a6a4cb28e40a0502c7289a84bc0b08c1f28ed7c3557569a27
salt:        0xad23d5255fd3107268faa79aab92acaed8c76481b103faf4cb590f43925cb412
address:     0x0B8Cd56e0648f1b61D826648B43703822244d68c
```

### V-4 — `bip39`, 12 words, passphrase `TREZOR`, index 0

The `bip39Seed` line is the published BIP39 test vector for entropy `0x00…00` with passphrase `TREZOR`
(trezor/python-mnemonic `vectors.json`, first English entry).

```text
mode:        bip39
phrase:      abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about
passphrase:  TREZOR
index:       0
bip39Seed:   0xc55257c360c07c72029aebc1b53c05ed0362ada38ead3e3e9efa3708e53495531f09a6987599d18264c1e1c92f2cf141630c7a3c4ab7c81b2f001698e7463b04
seed32:      0xc7d2f7e166de69451a54fb906a0ca1d08aa74d604d9a92c287374762f190cd97
pkHash:      0xfeac26ed531c80cecd99d9337ecfdb11d26a4404065eb5e6e07b1d10adde37dc
salt:        0x133bd0be7f0382dcf47a69f1c9c477941810eda41ebf5e13b681b8b0e8960021
address:     0xe18444B57768B0fa2a7c0D6269C604d8955A2995
```

### V-5 — `bip39`, 12 words, passphrase `TREZOR`, index 1

```text
mode:        bip39
phrase:      abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about
passphrase:  TREZOR
index:       1
bip39Seed:   0xc55257c360c07c72029aebc1b53c05ed0362ada38ead3e3e9efa3708e53495531f09a6987599d18264c1e1c92f2cf141630c7a3c4ab7c81b2f001698e7463b04
seed32:      0x07aa66a372debf980d7802495892edeb911ffde0d7b55c33dd3bd66e82528651
pkHash:      0xaed082898bed0ca750341810cf47a8ba98be48eede611b049d4a5e3a9ae93805
salt:        0x945707fca8b73dd0a73cd494664b5d40e4438601dfb8b6210e6a1eaad67dd21f
address:     0xa07489fFA0e94cE8884455d20985b1e83818C514
```

## 7. Reproducing a vector

With the frontend dependencies installed once (`pnpm install` in `frontend/`) and no build step:

```bash
node scripts/derive.mjs --mode legacy --phrase "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about" --index 0
node scripts/derive.mjs --mode bip39 --phrase "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about" --passphrase TREZOR --index 0
node scripts/derive.mjs --mode bip39 --phrase "…" --passphrase TREZOR --print bip39Seed
```

`--offline` skips the `address` line, which is resolved through the factory's
`accountAddress(bytes32,bytes32)` view at `0x734AcC20625451CA48b4D32ad08ff5aD2C85b049` on chain `44005`.

## 8. Using the mode

- **Create.** A new wallet takes `DEFAULT_ID` (`bip39`); a new phrase has no accounts, so nothing is lost.
- **Import.** Discovery derives *every* registered mode for the phrase and probes each address read-only:
  `eth_getCode`, on-chain `PK_HASH()`, and `tUSD8.balanceOf`. One conclusive `PK_HASH()` match resolves the
  mode; several evidence-backed accounts are all shown and the owner picks; no evidence means a new phrase,
  which takes the default mode. Nothing is ever inferred from balance alone.
- **Unlock.** No detection: the vault header records `derivation` (record `version: 3`). A record written
  before this existed is backfilled to `legacy`, which is the only value that build could have produced.
