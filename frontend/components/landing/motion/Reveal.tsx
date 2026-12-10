'use client';

import type { ReactNode } from 'react';
import { useInView } from './useInView';

type RevealProps = {
    children: ReactNode;
    className?: string;
    delay?: number;
};

// Rises and fades in the first time it scrolls into view.
export function Reveal({ children, className = '', delay = 0 }: RevealProps) {
    const { ref, seen } = useInView<HTMLDivElement>(0.15);

    return (
        <div className={`pp-reveal ${seen ? 'pp-in' : ''} ${className}`} ref={ref} style={{ transitionDelay: `${delay}s` }}>
            {children}
        </div>
    );
}
