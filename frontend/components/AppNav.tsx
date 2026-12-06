'use client';

import { usePathname } from 'next/navigation';
import { BottomNav } from './BottomNav';

const appRoutes = ['/app/home', '/app/bills', '/app/statement', '/app/agent', '/app/receive'];

export function AppNav() {
    const pathname = usePathname();
    const visible = appRoutes.includes(pathname) || pathname.startsWith('/app/receipts/');

    return visible ? <BottomNav /> : null;
}
