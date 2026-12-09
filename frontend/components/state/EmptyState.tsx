import type React from 'react';

/**
 * The empty state from `0008` §3.2: an icon, one sentence and one action that
 * would create the first row.
 *
 * `reason` decides the sentence — a page with no rows yet is a different fact
 * from a search that matched nothing — and a page may name its own subject
 * ("No transfers yet", "No bills yet") through `title` / `hint`.
 */
export type PageEmptyReason = 'no-rows' | 'filtered';

const SENTENCE: Record<PageEmptyReason, string> = {
    'no-rows': 'Nothing here yet.',
    filtered: 'Nothing matches that search.',
};

const EmptyState = ({
    reason,
    title,
    hint,
    action,
    compact = false,
}: {
    reason: PageEmptyReason;
    title?: string;
    hint?: string;
    action?: React.ReactNode;
    compact?: boolean;
}) => (
    <div className={`stg flex flex-col items-center gap-12 px-8 text-center ${compact ? 'py-20' : 'py-36'}`}>
        <span aria-hidden="true" className="flex h-[44px] w-[44px] items-center justify-center rounded-pill bg-surface text-muted">
            <svg fill="none" height="22" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="22">
                <path d="M3 9h18M6.5 4.5h11l2.5 4.5v9.5a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 18.5V9z" />
                <path d="M9 13h6" />
            </svg>
        </span>
        <div className="text-[16px] font-[600] leading-[1.35]">{title ?? SENTENCE[reason]}</div>
        {hint ? <div className="max-w-[290px] text-[13px] leading-[1.45] text-muted">{hint}</div> : null}
        {action ? <div className="mt-4 w-full max-w-[290px]">{action}</div> : null}
    </div>
);

export { EmptyState };
