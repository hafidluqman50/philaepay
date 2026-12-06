import type React from 'react';

type IconName = 'home' | 'bills' | 'statement' | 'agent';

const paths: Record<IconName, string> = {
    home: 'M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10',
    bills: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
    statement: 'M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4',
    agent: 'M12 3v3M12 18v3M3 12h3M18 12h3M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
};

const Icon = ({ name, className }: { name: IconName; className?: string }) => (
    <svg
        aria-hidden="true"
        className={className}
        fill="none"
        height="22"
        viewBox="0 0 24 24"
        width="22"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
    >
        <path d={paths[name]} />
    </svg>
);

export { Icon };
export type { IconName };
