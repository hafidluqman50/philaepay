import type { Receipt } from './types';

/**
 * The payment state machine from `docs/plans/0008-transaction-states.md` §3.3.
 *
 * The type enforces two rules that the old sheet had to remember by hand: there
 * is no hash field before `pending`, so the UI cannot print a hash it does not
 * have, and `confirmed` cannot be entered without a `txHash`.
 *
 * Nothing here reads the clock to advance a step. `reduceTx` only moves on an
 * event a caller observed: the press, the handoff to the mutation, the response.
 */
export type TxPhase =
    | { kind: 'confirm' }
    | { kind: 'signing'; startedAt: number }
    | { kind: 'signed'; startedAt: number; signedAt: number }
    | { kind: 'submitting'; startedAt: number; signedAt: number }
    | { kind: 'pending'; startedAt: number; signedAt: number; txHash: string }
    | { kind: 'confirmed'; txHash: string; receipt?: Receipt }
    | { kind: 'failed'; reason: string; txHash?: string; retryable: boolean };

export type TxEvent =
    | { type: 'start' }
    | { type: 'signed'; at: number }
    | { type: 'submitted' }
    | { type: 'hash'; txHash: string }
    | { type: 'confirmed'; receipt?: Receipt }
    | { type: 'failed'; reason: string; txHash?: string }
    | { type: 'reset' };

/** The hash the sheet is allowed to print, or `null` when there is none yet. */
export function hashOf(phase: TxPhase): string | null {
    if (phase.kind === 'pending' || phase.kind === 'confirmed') {
        return phase.txHash;
    }
    if (phase.kind === 'failed') {
        return phase.txHash ?? null;
    }
    return null;
}

/** True while the request may still land, so the sheet cannot be dismissed. */
export function isInFlight(phase: TxPhase): boolean {
    return phase.kind === 'signing'
        || phase.kind === 'signed'
        || phase.kind === 'submitting'
        || phase.kind === 'pending';
}

/** Retry is offered only when nothing was submitted: a second send would pay twice. */
export function canRetry(phase: TxPhase): boolean {
    return phase.kind === 'failed' && !phase.txHash;
}

/**
 * Reduces one event into the next phase. An event that does not apply to the
 * current phase returns the phase unchanged, so a late promise cannot move a
 * confirmed payment back to signing, and a repeated `start` cannot re-sign.
 */
export function reduceTx(phase: TxPhase, event: TxEvent): TxPhase {
    switch (event.type) {
        case 'reset':
            return { kind: 'confirm' };
        case 'start': {
            const retrying = phase.kind === 'failed' && !phase.txHash;
            if (phase.kind !== 'confirm' && !retrying) {
                return phase;
            }
            return { kind: 'signing', startedAt: Date.now() };
        }
        case 'signed': {
            if (phase.kind !== 'signing') {
                return phase;
            }
            return { kind: 'signed', startedAt: phase.startedAt, signedAt: event.at };
        }
        case 'submitted': {
            if (phase.kind !== 'signed') {
                return phase;
            }
            return { kind: 'submitting', startedAt: phase.startedAt, signedAt: phase.signedAt };
        }
        case 'hash': {
            if (phase.kind !== 'submitting') {
                return phase;
            }
            return {
                kind: 'pending',
                startedAt: phase.startedAt,
                signedAt: phase.signedAt,
                txHash: event.txHash,
            };
        }
        case 'confirmed': {
            if (phase.kind !== 'pending') {
                return phase;
            }
            return event.receipt
                ? { kind: 'confirmed', txHash: phase.txHash, receipt: event.receipt }
                : { kind: 'confirmed', txHash: phase.txHash };
        }
        case 'failed': {
            if (phase.kind === 'confirmed' || phase.kind === 'failed') {
                return phase;
            }
            const txHash = event.txHash ?? hashOf(phase) ?? undefined;
            return { kind: 'failed', reason: event.reason, txHash, retryable: !txHash };
        }
    }
}
