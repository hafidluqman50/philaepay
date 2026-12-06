import type React from 'react';
import { RouteTransition } from './RouteTransition';

const Screen = ({ children, nav = true, className = '', style }: { children: React.ReactNode; nav?: boolean; className?: string; style?: React.CSSProperties }) => (
    <main className={`relative mx-auto h-dvh w-full max-w-[390px] overflow-hidden bg-canvas text-ink ${className}`} style={style}>
        <RouteTransition nav={nav}>{children}</RouteTransition>
    </main>
);

const Eyebrow = ({ children }: { children: React.ReactNode }) => (
    <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">{children}</div>
);

const ScreenHeader = ({ eyebrow, title, back }: { eyebrow: string; title?: string; back?: boolean }) => (
    <header className="flex items-center gap-12 px-22 pt-24">
        {back ? <span className="flex h-[32px] w-[32px] items-center justify-center rounded-pill bg-surface text-muted">←</span> : null}
        <div>
            <Eyebrow>{eyebrow}</Eyebrow>
            {title ? <h1 className="mt-6 font-[300] text-[30px] leading-[36px] tracking-[-.3px] text-ink">{title}</h1> : null}
        </div>
    </header>
);

export { Screen, Eyebrow, ScreenHeader };
