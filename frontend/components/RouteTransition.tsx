'use client';

import { usePathname } from 'next/navigation';
import type React from 'react';

export function RouteTransition({ children, nav }: { children: React.ReactNode; nav: boolean }) {
    const pathname = usePathname();

    return (
        <div key={pathname} className={`scr h-full overflow-x-hidden overflow-y-auto ${nav ? 'pb-[96px]' : ''}`}>
            {children}
        </div>
    );
}
