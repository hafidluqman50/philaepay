import { describe, expect, it } from 'vitest';
import { RECORD_VERSION, migrateVaultRecord } from './vault';

/**
 * The header migration is pure JSON in/out, so it is testable without a browser.
 * The encrypted fields must come back byte-identical: the migration touches the
 * plaintext header only.
 */

const V2_RECORD = {
    version: 2,
    saltBytes: 'q83vEjRWeJq83vEjRWeJq8g=',
    iv: 'AAECAwQFBgcICQoL',
    data: 'mIqOj5CRkpOUlZaXmJmam5ydnsg=',
    address: '0xE171000000000000000000000000000000000000',
    pkHash: '0xe171518ef983aa1bd5fd197e62bf9717acd792ddb3f0c7460c7ef1ab1f0e1eaf',
    salt: '0x1111111111111111111111111111111111111111111111111111111111111111',
};

describe('migrateVaultRecord', () => {
    it('turns a version 2 record into version 3 with derivation legacy', () => {
        const { record, changed } = migrateVaultRecord(JSON.stringify(V2_RECORD));

        expect(changed).toBe(true);
        expect(record.version).toBe(RECORD_VERSION);
        expect(record.version).toBe(3);
        expect(record.derivation).toBe('legacy');
    });

    it('keeps saltBytes, iv and data byte-identical', () => {
        const { record } = migrateVaultRecord(JSON.stringify(V2_RECORD));

        expect(record.saltBytes).toBe(V2_RECORD.saltBytes);
        expect(record.iv).toBe(V2_RECORD.iv);
        expect(record.data).toBe(V2_RECORD.data);
        expect(record.address).toBe(V2_RECORD.address);
        expect(record.pkHash).toBe(V2_RECORD.pkHash);
        expect(record.salt).toBe(V2_RECORD.salt);
    });

    it('is idempotent and round-trips through JSON', () => {
        const first = migrateVaultRecord(JSON.stringify(V2_RECORD));
        const second = migrateVaultRecord(JSON.stringify(first.record));

        expect(second.changed).toBe(false);
        expect(second.record).toEqual(first.record);
        expect(JSON.parse(JSON.stringify(first.record))).toEqual(first.record);
    });

    it('leaves a current record untouched', () => {
        const current = { ...V2_RECORD, version: 3, derivation: 'bip39' };
        const { record, changed } = migrateVaultRecord(JSON.stringify(current));

        expect(changed).toBe(false);
        expect(record.derivation).toBe('bip39');
        expect(record.version).toBe(3);
    });

    it('never re-derives a recorded mode, even one it does not know', () => {
        const future = { ...V2_RECORD, version: 3, derivation: 'metamask-mldsa-1' };
        const { record, changed } = migrateVaultRecord(JSON.stringify(future));

        expect(changed).toBe(false);
        expect(record.derivation).toBe('metamask-mldsa-1');
    });

    it('backfills a record that has a version but no derivation', () => {
        const { version: _version, ...withoutVersion } = V2_RECORD;
        const { record, changed } = migrateVaultRecord(JSON.stringify(withoutVersion));

        expect(changed).toBe(true);
        expect(record.version).toBe(3);
        expect(record.derivation).toBe('legacy');
    });

    it('throws on malformed JSON so the caller can return no meta', () => {
        expect(() => migrateVaultRecord('{not json')).toThrow();
    });
});
