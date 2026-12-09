'use client';

import type { PageEmptyReason } from '@/components/state/EmptyState';

/**
 * The page state model from `docs/plans/0008-transaction-states.md` §3.2.
 *
 *   loading -> skeleton with the real layout
 *   error   -> message plus retry
 *   empty   -> one sentence plus the action that creates the first row
 *   ready   -> content, with `stale` set when a refresh failed on cached data
 */
export type PageState<T> =
    | { kind: 'loading' }
    | { kind: 'ready'; data: T; stale: boolean; retry: () => void }
    | { kind: 'empty'; reason: PageEmptyReason }
    | { kind: 'error'; message: string; retry: () => void };

/**
 * The parts of a TanStack Query result this hook is allowed to read. Pages pass
 * `useQuery(...)` straight in; nothing else has to know the field names.
 */
export type QueryLike<T> = {
    data: T | undefined;
    error: unknown;
    isPending: boolean;
    isError: boolean;
    isRefetchError: boolean;
    refetch: () => unknown;
};

const describe = (error: unknown): string => {
    if (error instanceof Error && error.message) {
        return error.message;
    }
    if (typeof error === 'string' && error) {
        return error;
    }
    return 'The request did not complete. Nothing was changed.';
};

/**
 * Maps one query — or the query plus the secondary queries a page also reads —
 * to exactly four states. This is the only place that inspects
 * `isPending` / `isError` / `isRefetchError`, so a page cannot invent a fifth
 * state. `isEmpty` is per page: `statement` decides that zero categories is
 * empty while `home` decides that zero accounts is.
 *
 * Note on staleness: TanStack's own `isStale` only means "older than
 * `staleTime`", which is true for almost every query in this app
 * (`staleTime: 0`) and would leave a banner on a healthy page. The state the
 * plan asks for — a refresh failed while previous data is present — is
 * `isRefetchError` (an error *with* data), so that is what `stale` reports.
 */
type Options<T> = { isEmpty?: (data: T) => boolean; reason?: PageEmptyReason };

/** One query — the common case. */
export function usePageState<T>(query: QueryLike<T>, options?: Options<T>): PageState<T>;
/** The primary query plus the secondary ones the same page reads. */
export function usePageState<T>(
    queries: [QueryLike<T>, ...QueryLike<unknown>[]],
    options?: Options<T>,
): PageState<T>;
export function usePageState<T>(
    query: QueryLike<T> | [QueryLike<T>, ...QueryLike<unknown>[]],
    options: Options<T> = {},
): PageState<T> {
    const queries = (Array.isArray(query) ? query : [query]) as QueryLike<unknown>[];
    const primary = queries[0] as QueryLike<T>;

    const retry = (): void => {
        const failed = queries.filter((item) => item.isError);
        if (failed.length === 0) {
            void primary.refetch();
            return;
        }
        for (const item of failed) {
            void item.refetch();
        }
    };

    // The page's whole layout is a skeleton until every query it reads has
    // answered, so a half-loaded page never shows a section that looks empty.
    if (queries.some((item) => item.isPending)) {
        return { kind: 'loading' };
    }

    // A page cannot render if one of the queries it reads failed without data:
    // the section that query feeds would silently look empty. A failure *with*
    // data is staleness, handled below.
    const broken = queries.find((item) => item.isError && item.data === undefined);
    if (broken) {
        return { kind: 'error', message: describe(broken.error), retry };
    }

    const data = primary.data;
    if (data === undefined) {
        // Neither pending nor failed and still no data (for example a disabled
        // query) — the skeleton is the honest state rather than a blank frame.
        return { kind: 'loading' };
    }

    if (options.isEmpty?.(data)) {
        return { kind: 'empty', reason: options.reason ?? 'no-rows' };
    }

    const stale = queries.some((item) => item.isError || item.isRefetchError);
    return { kind: 'ready', data, stale, retry };
}
