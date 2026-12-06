'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from './icons';

const tabs: { href: string; label: string; icon: IconName }[] = [
    { href: '/app/home', label: 'Home', icon: 'home' },
    { href: '/app/bills', label: 'Bills', icon: 'bills' },
    { href: '/app/statement', label: 'Statement', icon: 'statement' },
    { href: '/app/agent', label: 'Agent', icon: 'agent' },
];

function activeIndex(pathname: string): number {
    if (pathname.startsWith('/app/bills')) {
        return 1;
    }
    if (pathname.startsWith('/app/statement')) {
        return 2;
    }
    if (pathname.startsWith('/app/agent')) {
        return 3;
    }
    return 0;
}

const BottomNav = () => {
    const pathname = usePathname();
    const index = activeIndex(pathname);

    return (
        <nav className="fixed bottom-0 left-1/2 z-10 flex h-[80px] w-full max-w-[390px] -translate-x-1/2 border-t border-hairline bg-page px-[8px] pb-[14px]">
            <span
                className="navi"
                style={{
                    left: `calc(8px + ${index} * (100% - 16px) / 4 + 8px)`,
                    width: 'calc((100% - 16px) / 4 - 16px)',
                }}
            />
            {tabs.map((tab, tabIndex) => {
                const active = tabIndex === index;
                return (
                    <Link
                        key={tab.href}
                        aria-label={tab.label}
                        className={`tab relative z-[1] flex flex-1 flex-col items-center justify-center gap-[3px] font-[600] text-[11px] tracking-[.4px] ${active ? 'text-ink' : 'text-muted'}`}
                        href={tab.href}
                    >
                        <span className={active ? 'act flex text-red' : 'flex text-muted'}>
                            <Icon name={tab.icon} />
                        </span>
                        {tab.label}
                    </Link>
                );
            })}
        </nav>
    );
};

export { BottomNav };
