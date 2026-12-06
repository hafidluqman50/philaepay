'use client';

import { useRouter } from 'next/navigation';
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

const DebitCard = ({ variant, balance = 0, address = '', session }: DebitCardProps) => {
    const router = useRouter();

    if (variant === 'physical') {
        return (
            <div
                className="flex h-[186px] w-[300px] shrink-0 snap-start flex-col justify-between rounded-bigcard px-22 py-18 shadow-[inset_0_0_0_1px_#666]"
                style={{ background: 'repeating-linear-gradient(135deg,transparent 0 10px,#202020 10px 11px)' }}
            >
                <span className="font-[600] text-[16px]">Physical card</span>
                <span className="text-[14px] leading-[1.45] text-soft">A card partner spends from the same wallet with its own limit. Card payments arrive with merchant data for your statement.</span>
                <span className="self-start rounded-tag px-8 py-[3px] text-[11px] font-[600] tracking-[.4px] text-muted shadow-[inset_0_0_0_1px_#666]">Roadmap · not in demo</span>
            </div>
        );
    }

    if (variant === 'agent') {
        const spent = session?.spentTotal ?? 0;
        const cap = session?.totalCap ?? 0;
        const percent = cap > 0 ? Math.min(100, Math.round((spent / cap) * 100)) : 0;
        const revoked = session !== undefined && !session.active;
        return (
            <button
                className="card relative flex h-[186px] w-[300px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-bigcard border-0 bg-red px-22 py-18 text-left text-white"
                onClick={() => router.push('/app/agent')}
                style={{ filter: revoked ? 'grayscale(1) brightness(.6)' : 'none', transition: 'filter .4s' }}
                type="button"
            >
                <span aria-hidden="true" className="shine" style={{ animationDelay: '.5s' }} />
                <span className="flex w-full items-center justify-between gap-12">
                    <span className="font-[600] text-[16px]">Philae agent</span>
                    <span className="text-[11px] font-[600] tracking-[.6px]">{revoked ? 'PAUSED' : 'ACTIVE'}</span>
                </span>
                <span className="flex w-full flex-col">
                    <span className="flex items-center justify-between gap-12 text-[13px]">
                        <span>Spent {token(spent)} of {token(cap)}</span>
                        <span>bills &amp; subscriptions</span>
                    </span>
                    <span className="mt-8 block h-4 w-full rounded-pill bg-black/30">
                        <span className="bar block h-full rounded-pill bg-white" style={{ width: `${percent}%` }} />
                    </span>
                </span>
                <span className="flex w-full items-center justify-between gap-12">
                    <span className="font-mono text-[14px] tracking-[1px]">SESSION {session ? sessionKey(session.sessionKey) : '—'}</span>
                    <span className="text-[11px] font-[600] tracking-[.6px]">THRU {session ? sessionExpiry(session.expiresAt) : '—'}</span>
                </span>
                {revoked ? (
                    <span className="pop absolute right-18 top-64 rotate-[-8deg] rounded-[4px] border-2 border-white px-10 py-4 font-[600] tracking-[1.6px]">REVOKED</span>
                ) : null}
            </button>
        );
    }

    const balanceLabel = (balance / 1_000_000).toFixed(2);
    const balChars = balanceLabel.split('').map((char) => ({ digit: char !== '.', dot: char === '.', y: char === '.' ? 0 : Number(char) * 1.1 }));

    return (
        <div className="card relative flex h-[186px] w-[300px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-bigcard bg-black px-22 py-18 shadow-[inset_0_0_0_1px_#303030]">
            <span aria-hidden="true" className="shine" />
            <div className="flex items-center justify-between gap-12">
                <span className="font-[600] text-[16px]">Philae<span className="text-red">Pay</span></span>
                <span className="text-[11px] font-[600] tracking-[.6px] text-muted">tUSD8 · AEVUM</span>
            </div>
            <div className="flex items-end justify-between gap-12">
                <div>
                    <div className="text-[11px] font-[600] tracking-[.6px] text-muted">BALANCE</div>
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
                <span aria-hidden="true" className="grid h-[28px] w-[38px] grid-cols-2 gap-[2px] rounded-chipcard bg-chip p-4 shadow-[inset_0_0_0_1px_#666]">
                    <span className="rounded-[2px] border border-outline" />
                    <span className="rounded-[2px] border border-outline" />
                </span>
            </div>
            <div className="flex items-center justify-between gap-12">
                <span className="font-mono text-[14px] tracking-[1px] text-soft">{cardAddress(address)}</span>
                <span className="text-[11px] font-[600] tracking-[.6px] text-muted">MAIN</span>
            </div>
        </div>
    );
};

export { DebitCard };
