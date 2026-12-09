'use client';

import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { useRouter } from 'next/navigation';
import { MetalArt } from '@/components/card/MetalArt';
import type { Session } from '@/lib/types';

type DebitCardProps = {
    variant: 'main' | 'agent' | 'physical';
    balance?: number;
    address?: string;
    session?: Session;
};

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

const token = (value: number) => (value / 1_000_000).toFixed(3).replace(/0$/, '');

const cardAddress = (address: string) => (address.length >= 10 ? `${address.slice(0, 6)} •••• •••• ${address.slice(-4)}` : address);

const sessionKey = (key: string) => (key.length >= 10 ? `${key.slice(0, 6)} ••• ${key.slice(-4)}` : key);

const sessionExpiry = (value: string) => new Date(value).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit' });

const ENGRAVED = { textShadow: '0 1px 1px rgba(0,0,0,.85)' };

// Tilt the card toward the pointer and move a soft highlight with it. Writes CSS variables, so no re-render.
const useTilt = () => {
    const ref = useRef<HTMLElement | null>(null);
    const still = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const onPointerMove = (event: PointerEvent<HTMLElement>) => {
        const el = ref.current;
        if (!el || still() || event.pointerType === 'touch') {
            return;
        }
        const box = el.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width;
        const y = (event.clientY - box.top) / box.height;
        el.style.setProperty('--rx', `${((0.5 - y) * 8).toFixed(2)}deg`);
        el.style.setProperty('--ry', `${((x - 0.5) * 10).toFixed(2)}deg`);
        el.style.setProperty('--lx', `${(x * 100).toFixed(1)}%`);
        el.style.setProperty('--ly', `${(y * 100).toFixed(1)}%`);
        el.style.setProperty('--lo', '1');
    };
    const onPointerLeave = () => {
        const el = ref.current;
        if (!el) {
            return;
        }
        el.style.setProperty('--rx', '0deg');
        el.style.setProperty('--ry', '0deg');
        el.style.setProperty('--lo', '0');
    };
    return { ref, onPointerMove, onPointerLeave };
};

const TILT_STYLE = { transform: 'perspective(700px) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg))', transition: 'transform .25s ease-out' };

const Glare = () => (
    <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(240px circle at var(--lx, 50%) var(--ly, 0%), rgba(255,255,255,.14), transparent 60%)', opacity: 'var(--lo, 0)', transition: 'opacity .3s' }}
    />
);

const PhysicalCard = ({ address }: { address: string }) => {
    const [flipped, setFlipped] = useState(false);
    const face = 'absolute inset-0 overflow-hidden rounded-bigcard shadow-[inset_0_0_0_1px_rgba(255,255,255,.12)] [backface-visibility:hidden]';
    return (
        <button
            aria-label={flipped ? 'Physical card, back. Roadmap, not in demo. Tap to turn over.' : 'Physical card, front. Roadmap, not in demo. Tap to turn over.'}
            className="card relative h-[186px] w-[300px] shrink-0 snap-start border-0 bg-transparent p-0 text-left [perspective:900px]"
            onClick={() => setFlipped((value) => !value)}
            type="button"
        >
            <span className="absolute inset-0 transition-transform duration-700 ease-[cubic-bezier(.65,0,.35,1)] [transform-style:preserve-3d]" style={{ transform: flipped ? 'rotateY(180deg)' : 'none' }}>
                <span className={`${face} bg-[#0b0b0c]`}>
                    <MetalArt address={address} variant="front" />
                </span>
                <span className={`${face} bg-[#0b0b0c] [transform:rotateY(180deg)]`}>
                    <MetalArt address={address} variant="back" />
                </span>
            </span>
            <span className="absolute left-14 top-12 rounded-tag bg-black/55 px-7 py-[3px] text-[10px] font-[600] uppercase tracking-[.8px] text-soft shadow-[inset_0_0_0_1px_rgba(255,255,255,.25)]">Roadmap · not in demo</span>
        </button>
    );
};

const DebitCard = ({ variant, balance = 0, address = '', session }: DebitCardProps) => {
    const router = useRouter();
    const tilt = useTilt();

    if (variant === 'physical') {
        return <PhysicalCard address={address} />;
    }

    if (variant === 'agent') {
        const spent = session?.spentTotal ?? 0;
        const cap = session?.totalCap ?? 0;
        const percent = cap > 0 ? Math.min(100, Math.round((spent / cap) * 100)) : 0;
        const revoked = session !== undefined && !session.active;
        return (
            <button
                className="card relative h-[186px] w-[300px] shrink-0 snap-start border-0 bg-transparent p-0 text-left text-white"
                onClick={() => router.push('/app/agent')}
                onPointerLeave={tilt.onPointerLeave}
                onPointerMove={tilt.onPointerMove}
                ref={(el) => { tilt.ref.current = el; }}
                style={{ filter: revoked ? 'grayscale(1) brightness(.6)' : 'none', transition: 'filter .4s' }}
                type="button"
            >
                <span
                    className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-bigcard bg-red px-22 py-18 shadow-[inset_0_0_0_1px_rgba(255,255,255,.18)]"
                    style={{ ...TILT_STYLE, textShadow: '0 1px 1px rgba(80,0,0,.6)' }}
                >
                    <MetalArt variant="agent" />
                    <Glare />
                    <span aria-hidden="true" className="shine" style={{ animationDelay: '.5s' }} />
                    <span className="relative flex w-full items-center justify-between gap-12">
                        <span className="font-[600] text-[16px]">Philae agent</span>
                        <span className="text-[11px] font-[600] tracking-[.6px]">{revoked ? 'PAUSED' : 'ACTIVE'}</span>
                    </span>
                    <span className="relative flex w-full flex-col">
                        <span className="flex items-center justify-between gap-12 text-[13px]">
                            <span>Spent {token(spent)} of {token(cap)}</span>
                            <span>bills &amp; subscriptions</span>
                        </span>
                        <span className="mt-8 block h-4 w-full rounded-pill bg-black/30">
                            <span className="bar block h-full rounded-pill bg-white" style={{ width: `${percent}%` }} />
                        </span>
                    </span>
                    <span className="relative flex w-full items-center justify-between gap-12">
                        <span className="whitespace-nowrap font-mono text-[13px] tracking-[.4px]">SESSION {session ? sessionKey(session.sessionKey) : '—'}</span>
                        <span className="whitespace-nowrap text-[11px] font-[600] tracking-[.6px]">THRU {session ? sessionExpiry(session.expiresAt) : '—'}</span>
                    </span>
                    {revoked ? (
                        <span className="pop absolute right-18 top-64 rotate-[-8deg] rounded-[4px] border-2 border-white px-10 py-4 font-[600] tracking-[1.6px]">REVOKED</span>
                    ) : null}
                </span>
            </button>
        );
    }

    const balanceLabel = (balance / 1_000_000).toFixed(2);
    const balChars = balanceLabel.split('').map((char) => ({ digit: char !== '.', dot: char === '.', y: char === '.' ? 0 : Number(char) * 1.1 }));

    return (
        <div
            className="card relative h-[186px] w-[300px] shrink-0 snap-start"
            onPointerLeave={tilt.onPointerLeave}
            onPointerMove={tilt.onPointerMove}
            ref={(el) => { tilt.ref.current = el; }}
        >
            <div
                className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-bigcard bg-[#0b0b0c] px-22 py-18 text-[#eeeef2] shadow-[inset_0_0_0_1px_rgba(255,255,255,.12)]"
                style={{ ...TILT_STYLE, ...ENGRAVED }}
            >
                <MetalArt variant="account" />
                <Glare />
                <span aria-hidden="true" className="shine" />
                <div className="relative flex items-center justify-between gap-12">
                    <span className="font-[600] text-[16px]">Philae<span className="text-red">Pay</span></span>
                    <span className="text-[11px] font-[600] tracking-[.6px] text-[rgba(228,228,236,.62)]">tUSD8 · AEVUM</span>
                </div>
                <div className="relative">
                    <div className="text-[11px] font-[600] tracking-[.6px] text-[rgba(228,228,236,.62)]">BALANCE</div>
                    <div className="font-[300] text-[42px] leading-[1.1]" aria-label={`${balanceLabel} tUSD8`}>
                        {balChars.map((char, index) => (char.digit ? (
                            <span key={index} aria-hidden="true" className="odo">
                                <span className="col" style={{ transform: `translateY(-${char.y}em)` }}>
                                    {DIGITS.map((digit) => <span key={digit}>{digit}</span>)}
                                </span>
                            </span>
                        ) : (
                            <span key={index} aria-hidden="true">.</span>
                        )))}
                    </div>
                </div>
                <div className="relative flex items-center justify-between gap-12">
                    <span className="font-mono text-[14px] tracking-[1px]">{cardAddress(address)}</span>
                    <span className="text-[11px] font-[600] tracking-[.6px] text-[rgba(228,228,236,.62)]">MAIN</span>
                </div>
            </div>
        </div>
    );
};

export { DebitCard };
