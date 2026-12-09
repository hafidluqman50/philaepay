'use client';

import { useState } from 'react';

/**
 * The error state from `0008` §3.2: the API message verbatim, a retry and a
 * "copy details" control, so a user can paste the reason into a report without
 * a screenshot.
 *
 * A network failure is named as a connection problem rather than folded into a
 * generic "something went wrong" (§6).
 */
const isNetworkError = (message: string): boolean =>
    /failed to fetch|networkerror|network error|fetch failed|load failed|offline/i.test(message);

const ErrorState = ({
    message,
    onRetry,
    details,
    compact = false,
}: {
    message: string;
    onRetry?: () => void;
    details?: string;
    compact?: boolean;
}) => {
    const [copied, setCopied] = useState(false);
    const network = isNetworkError(message);
    const headline = network ? 'Could not reach the server' : 'This did not load';
    const copyText = [headline, message, details].filter(Boolean).join('\n\n');

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(copyText);
            setCopied(true);
        } catch {
            setCopied(false);
        }
    };

    return (
        <div
            className={`stg flex flex-col items-center gap-12 px-8 text-center ${compact ? 'py-20' : 'py-32'}`}
            role="alert"
        >
            <span aria-hidden="true" className="flex h-[44px] w-[44px] items-center justify-center rounded-pill bg-surface text-red-text">
                <svg fill="none" height="22" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="22">
                    <path d="M12 8v5M12 16.5v.5M10.3 3.9 2.6 17.2A1.6 1.6 0 0 0 4 19.6h16a1.6 1.6 0 0 0 1.4-2.4L13.7 3.9a1.6 1.6 0 0 0-2.8 0z" />
                </svg>
            </span>
            <div className="text-[16px] font-[600] leading-[1.35]">{headline}</div>
            <div className="max-w-[300px] break-words text-[13px] leading-[1.45] text-muted">{message}</div>
            {details ? <div className="max-w-[300px] break-words font-mono text-[11px] leading-[1.45] text-muted">{details}</div> : null}
            <div className="mt-4 flex w-full max-w-[300px] flex-col gap-8">
                {onRetry ? (
                    <button className="b bp w-full" onClick={onRetry} type="button">
                        Try again
                    </button>
                ) : null}
                <button className="b bg w-full" onClick={copy} type="button">
                    {copied ? 'Details copied' : 'Copy details'}
                </button>
            </div>
        </div>
    );
};

export { ErrorState, isNetworkError };
