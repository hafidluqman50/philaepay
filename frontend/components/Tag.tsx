import type React from 'react';
import { cva } from 'class-variance-authority';

interface TagProps {
    tone?: 'verified' | 'none';
    children: React.ReactNode;
}

/** `.ok` / `.no` from the prototype: 11px/600/.4px, radius 4, padding 3px 8px. */
const tagStyle = cva('inline-flex items-center rounded-tag px-8 py-[3px] font-[600] text-[11px] tracking-[.4px]', {
    variants: {
        tone: {
            verified: 'bg-green-tag text-green-text',
            none: 'text-muted ring-1 ring-inset ring-outline',
        },
    },
    defaultVariants: { tone: 'none' },
});

const Tag = ({ tone, children }: TagProps) => <span className={tagStyle({ tone })}>{children}</span>;

export { Tag };
