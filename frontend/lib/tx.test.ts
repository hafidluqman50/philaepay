import { describe, expect, it } from 'vitest';
import { canRetry, hashOf, isInFlight, reduceTx } from './tx';
import type { TxPhase } from './tx';
import type { Receipt } from './types';

const receipt: Receipt = {
    digest: '0xreceipt',
    txHash: '0xreceipttx',
    blockTime: '2026-12-08T10:00:00Z',
    account: '0xaccount',
    signer: '0xsigner',
    merchantId: 7,
    to: '0xmerchant',
    amount: 3_000_000,
    category: 1,
    issuedAt: '2026-12-08T10:00:00Z',
    status: 'verified',
    kind: 'payment',
};

const signing: TxPhase = { kind: 'signing', startedAt: 1_000 };
const signed: TxPhase = { kind: 'signed', startedAt: 1_000, signedAt: 1_200 };
const submitting: TxPhase = { kind: 'submitting', startedAt: 1_000, signedAt: 1_200 };
const pending: TxPhase = { kind: 'pending', startedAt: 1_000, signedAt: 1_200, txHash: '0xabc' };
const confirmed: TxPhase = { kind: 'confirmed', txHash: '0xabc', receipt };
const failedBeforeSend: TxPhase = { kind: 'failed', reason: 'no gas', retryable: true };
const failedAfterSend: TxPhase = { kind: 'failed', reason: 'relay rejected', txHash: '0xabc', retryable: false };

describe('reduceTx legal transitions', () => {
    it('moves confirm -> signing -> signed -> submitting -> pending -> confirmed', () => {
        const started = reduceTx({ kind: 'confirm' }, { type: 'start' });
        expect(started.kind).toBe('signing');
        expect(started.kind === 'signing' && started.startedAt).toBeGreaterThan(0);

        const wasSigned = reduceTx(started, { type: 'signed', at: 1_500 });
        expect(wasSigned).toEqual({ kind: 'signed', startedAt: started.kind === 'signing' ? started.startedAt : 0, signedAt: 1_500 });

        const wasSubmitted = reduceTx(wasSigned, { type: 'submitted' });
        expect(wasSubmitted.kind).toBe('submitting');

        const hasHash = reduceTx(wasSubmitted, { type: 'hash', txHash: '0xabc' });
        expect(hasHash).toEqual({
            kind: 'pending',
            startedAt: wasSigned.kind === 'signed' ? wasSigned.startedAt : 0,
            signedAt: 1_500,
            txHash: '0xabc',
        });

        const wasConfirmed = reduceTx(hasHash, { type: 'confirmed' });
        expect(wasConfirmed).toEqual({ kind: 'confirmed', txHash: '0xabc' });
    });

    it('carries the receipt into confirmed only when one was returned', () => {
        expect(reduceTx(pending, { type: 'confirmed', receipt })).toEqual({ kind: 'confirmed', txHash: '0xabc', receipt });
        expect(reduceTx(pending, { type: 'confirmed' })).toEqual({ kind: 'confirmed', txHash: '0xabc' });
    });

    it('fails from signing, submitting and pending', () => {
        expect(reduceTx(signing, { type: 'failed', reason: 'locked' })).toEqual({ kind: 'failed', reason: 'locked', txHash: undefined, retryable: true });
        expect(reduceTx(submitting, { type: 'failed', reason: 'relay down' })).toEqual({ kind: 'failed', reason: 'relay down', txHash: undefined, retryable: true });
        expect(reduceTx(pending, { type: 'failed', reason: 'reverted' })).toEqual({ kind: 'failed', reason: 'reverted', txHash: '0xabc', retryable: false });
    });

    it('keeps the hash an event names even after a failed phase', () => {
        expect(reduceTx(submitting, { type: 'failed', reason: 'timeout', txHash: '0xdef' })).toEqual({
            kind: 'failed',
            reason: 'timeout',
            txHash: '0xdef',
            retryable: false,
        });
    });

    it('retries only from a failure that has no hash', () => {
        const retried = reduceTx(failedBeforeSend, { type: 'start' });
        expect(retried.kind).toBe('signing');
        expect(reduceTx(failedAfterSend, { type: 'start' })).toBe(failedAfterSend);
    });

    it('resets to confirm', () => {
        expect(reduceTx(confirmed, { type: 'reset' })).toEqual({ kind: 'confirm' });
        expect(reduceTx(failedAfterSend, { type: 'reset' })).toEqual({ kind: 'confirm' });
    });
});

describe('reduceTx illegal transitions are ignored', () => {
    it('confirmed never leaves confirmed on a late event', () => {
        expect(reduceTx(confirmed, { type: 'signed', at: 2_000 })).toBe(confirmed);
        expect(reduceTx(confirmed, { type: 'start' })).toBe(confirmed);
        expect(reduceTx(confirmed, { type: 'submitted' })).toBe(confirmed);
        expect(reduceTx(confirmed, { type: 'hash', txHash: '0xother' })).toBe(confirmed);
        expect(reduceTx(confirmed, { type: 'failed', reason: 'late' })).toBe(confirmed);
    });

    it('a repeated start while signing is ignored', () => {
        expect(reduceTx(signing, { type: 'start' })).toBe(signing);
        expect(reduceTx(submitting, { type: 'start' })).toBe(submitting);
        expect(reduceTx(pending, { type: 'start' })).toBe(pending);
    });

    it('does not skip the signature step', () => {
        expect(reduceTx({ kind: 'confirm' }, { type: 'submitted' })).toEqual({ kind: 'confirm' });
        expect(reduceTx({ kind: 'confirm' }, { type: 'signed', at: 1 })).toEqual({ kind: 'confirm' });
        expect(reduceTx({ kind: 'confirm' }, { type: 'hash', txHash: '0xabc' })).toEqual({ kind: 'confirm' });
        expect(reduceTx(signing, { type: 'submitted' })).toBe(signing);
        expect(reduceTx(signed, { type: 'hash', txHash: '0xabc' })).toBe(signed);
    });

    it('cannot confirm without a hash', () => {
        expect(reduceTx(signing, { type: 'confirmed' })).toBe(signing);
        expect(reduceTx(submitting, { type: 'confirmed' })).toBe(submitting);
    });

    it('a failed phase stays failed', () => {
        expect(reduceTx(failedBeforeSend, { type: 'signed', at: 2 })).toBe(failedBeforeSend);
        expect(reduceTx(failedBeforeSend, { type: 'failed', reason: 'again' })).toBe(failedBeforeSend);
        expect(reduceTx(failedAfterSend, { type: 'confirmed' })).toBe(failedAfterSend);
    });
});

describe('guards', () => {
    it('hashOf exposes a hash only from pending onwards', () => {
        expect(hashOf({ kind: 'confirm' })).toBeNull();
        expect(hashOf(signing)).toBeNull();
        expect(hashOf(signed)).toBeNull();
        expect(hashOf(submitting)).toBeNull();
        expect(hashOf(pending)).toBe('0xabc');
        expect(hashOf(confirmed)).toBe('0xabc');
        expect(hashOf(failedBeforeSend)).toBeNull();
        expect(hashOf(failedAfterSend)).toBe('0xabc');
    });

    it('canRetry is false once a hash exists', () => {
        expect(canRetry({ kind: 'confirm' })).toBe(false);
        expect(canRetry(failedBeforeSend)).toBe(true);
        expect(canRetry(failedAfterSend)).toBe(false);
        expect(canRetry(pending)).toBe(false);
        expect(canRetry(confirmed)).toBe(false);
    });

    it('isInFlight covers everything between the press and the response', () => {
        expect(isInFlight({ kind: 'confirm' })).toBe(false);
        expect(isInFlight(signing)).toBe(true);
        expect(isInFlight(signed)).toBe(true);
        expect(isInFlight(submitting)).toBe(true);
        expect(isInFlight(pending)).toBe(true);
        expect(isInFlight(confirmed)).toBe(false);
        expect(isInFlight(failedBeforeSend)).toBe(false);
    });
});
