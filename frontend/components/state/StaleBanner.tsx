'use client';

/**
 * One muted line above content whose data is present but its last refresh
 * failed (§3.2). It never replaces the data — a balance the user is reading
 * stays on screen — and it offers a retry without blocking.
 */
const StaleBanner = ({
    message = 'Showing the last saved data. Could not refresh just now.',
    onRetry,
}: {
    message?: string;
    onRetry?: () => void;
}) => (
    <div className="mx-22 mt-12 flex items-center gap-8 rounded-card bg-sheet px-14 py-10 text-[12px] leading-[1.4] text-muted">
        <span aria-hidden="true" className="h-[6px] w-[6px] shrink-0 rounded-pill bg-muted" />
        <span className="min-w-0 flex-1">{message}</span>
        {onRetry ? (
            <button className="cursor-pointer border-0 bg-transparent p-0 font-[600] text-[12px] tracking-[.4px] text-soft" onClick={onRetry} type="button">
                Retry
            </button>
        ) : null}
    </div>
);

export { StaleBanner };
