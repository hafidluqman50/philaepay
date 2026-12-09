'use client';

import { useId } from 'react';
import type { ReactNode } from 'react';

type MetalArtProps = {
    variant: 'account' | 'agent' | 'front' | 'back';
    address?: string;
};

const W = 1712;
const H = 1080;
const R = 64;
const S = 50;
const OX = 50;
const OY = 40;
const SANS = "'IBM Plex Sans', sans-serif";
const MONO = "'IBM Plex Mono', monospace";
const P_NODES: [number, number][] = [[30, 100], [30, 20], [70, 20], [90, 40], [70, 60], [30, 60]];

const cardAddress = (address: string) => (address.length >= 10 ? `${address.slice(0, 6)}  ••••  ••••  ${address.slice(-4)}`.toUpperCase().replace('0X', '0x') : address);

const Defs = ({ id }: { id: (name: string) => string }) => (
    <defs>
        <clipPath id={id('card')}><rect height={H} rx={R} width={W} /></clipPath>
        <linearGradient id={id('base')} x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#151517" /><stop offset=".45" stopColor="#0b0b0c" /><stop offset="1" stopColor="#1a1a1d" />
        </linearGradient>
        <linearGradient id={id('red')} x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#e8352a" /><stop offset=".5" stopColor="#c22217" /><stop offset="1" stopColor="#9c180f" />
        </linearGradient>
        <radialGradient cx=".86" cy=".08" id={id('sheen')} r=".75">
            <stop offset="0" stopColor="#fff" stopOpacity=".16" /><stop offset=".5" stopColor="#fff" stopOpacity=".04" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('band')} x1="0" x2="1" y1="0" y2=".35">
            <stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".52" stopColor="#fff" stopOpacity="0" />
            <stop offset=".6" stopColor="#fff" stopOpacity=".07" /><stop offset=".66" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <filter height="100%" id={id('brush')} width="100%" x="0" y="0">
            <feTurbulence baseFrequency="0.012 0.9" numOctaves={2} result="n" seed={4} type="fractalNoise" />
            <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.4 -0.55" />
        </filter>
        <linearGradient id={id('silver')} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#fbfbfd" /><stop offset=".38" stopColor="#b9b9c0" /><stop offset=".55" stopColor="#eeeef2" /><stop offset="1" stopColor="#8a8a92" />
        </linearGradient>
        <linearGradient id={id('silverH')} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#d9d9de" /><stop offset=".5" stopColor="#ffffff" /><stop offset="1" stopColor="#a9a9b0" />
        </linearGradient>
        <linearGradient id={id('chip')} x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#f2f2f4" /><stop offset=".35" stopColor="#bdbdc3" /><stop offset=".6" stopColor="#e9e9ed" /><stop offset="1" stopColor="#8f8f97" />
        </linearGradient>
        <linearGradient id={id('fade')} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="1" /><stop offset=".42" stopColor="#fff" stopOpacity=".85" /><stop offset=".72" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id('fadeR')} x1="1" x2="0" y1="0" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="1" /><stop offset=".4" stopColor="#fff" stopOpacity=".8" /><stop offset=".75" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id={id('latmask')}><rect fill={`url(#${id('fade')})`} height={H} width={W} /></mask>
        <mask id={id('latmaskR')}><rect fill={`url(#${id('fadeR')})`} height={H} width={W} /></mask>
        <pattern height={S} id={id('lat')} patternUnits="userSpaceOnUse" width={S} x={OX - S / 2} y={OY - S / 2}>
            <path d={`M${S / 2} 0V${S}M0 ${S / 2}H${S}`} stroke="#a8a8b0" strokeOpacity=".16" strokeWidth="1.4" />
            <circle cx={S / 2} cy={S / 2} fill="#c9c9d0" fillOpacity=".38" r="2.6" />
        </pattern>
        <pattern height={S} id={id('latW')} patternUnits="userSpaceOnUse" width={S} x={OX - S / 2} y={OY - S / 2}>
            <path d={`M${S / 2} 0V${S}M0 ${S / 2}H${S}`} stroke="#fff" strokeOpacity=".16" strokeWidth="1.4" />
            <circle cx={S / 2} cy={S / 2} fill="#fff" fillOpacity=".38" r="2.6" />
        </pattern>
        <linearGradient id={id('holo')} x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#7fd6ff" /><stop offset=".25" stopColor="#e6b8ff" /><stop offset=".5" stopColor="#ffe0a3" /><stop offset=".75" stopColor="#9fffd0" /><stop offset="1" stopColor="#8fb4ff" />
        </linearGradient>
        <radialGradient cx=".35" cy=".3" id={id('enamel')} r=".8">
            <stop offset="0" stopColor="#ff6a5c" /><stop offset=".55" stopColor="#da291c" /><stop offset="1" stopColor="#8e140b" />
        </radialGradient>
    </defs>
);

const Metal = ({ id, red = false }: { id: (name: string) => string; red?: boolean }) => (
    <>
        <rect fill={`url(#${id(red ? 'red' : 'base')})`} height={H} width={W} />
        <rect filter={`url(#${id('brush')})`} height={H} opacity={red ? 0.22 : 0.3} width={W} />
        <rect fill={`url(#${id('sheen')})`} height={H} width={W} />
        <rect fill={`url(#${id('band')})`} height={H} width={W} />
    </>
);

const Lattice = ({ id, reverse = false, white = false }: { id: (name: string) => string; reverse?: boolean; white?: boolean }) => (
    <rect fill={`url(#${id(white ? 'latW' : 'lat')})`} height={H} mask={`url(#${id(reverse ? 'latmaskR' : 'latmask')})`} width={W} />
);

const Edge = ({ id }: { id: (name: string) => string }) => (
    <>
        <rect fill="none" height={H - 4} rx={R - 2} stroke={`url(#${id('silverH')})`} strokeOpacity=".55" strokeWidth="3" width={W - 4} x="2" y="2" />
        <rect fill="none" height={H - 14} rx={R - 7} stroke="#000" strokeOpacity=".6" strokeWidth="3" width={W - 14} x="7" y="7" />
    </>
);

// The P mark laid into the lattice, three cells a unit, with red enamel nodes.
const BigP = ({ id, x0, y0, c }: { id: (name: string) => string; x0: number; y0: number; c: number }) => {
    const d = `M${x0} ${y0 + 4 * c}V${y0}H${x0 + 2 * c}A${c} ${c} 0 0 1 ${x0 + 2 * c} ${y0 + 2 * c}H${x0}`;
    const nodes: [number, number][] = [[x0, y0 + 4 * c], [x0, y0], [x0 + 2 * c, y0], [x0 + 3 * c, y0 + c], [x0 + 2 * c, y0 + 2 * c], [x0, y0 + 2 * c]];
    return (
        <>
            <path d={d} fill="none" stroke="#000" strokeLinecap="round" strokeLinejoin="round" strokeOpacity=".55" strokeWidth="13" transform="translate(0 3)" />
            <path d={d} fill="none" stroke={`url(#${id('silver')})`} strokeLinecap="round" strokeLinejoin="round" strokeOpacity=".42" strokeWidth="7" />
            {nodes.map(([x, y]) => (
                <g key={`${x}-${y}`}>
                    <circle cx={x} cy={y} fill={`url(#${id('silver')})`} fillOpacity=".8" r="15" />
                    <circle cx={x} cy={y} fill={`url(#${id('enamel')})`} r="10" />
                    <circle cx={x - 3} cy={y - 3.5} fill="#fff" fillOpacity=".55" r="3" />
                </g>
            ))}
        </>
    );
};

const Chip = ({ id, x, y }: { id: (name: string) => string; x: number; y: number }) => {
    const w = 236;
    const h = 180;
    const r = 30;
    return (
        <g transform={`translate(${x} ${y})`}>
            <rect fill="#000" fillOpacity=".6" height={h + 2} rx={r + 2} width={w + 4} x="-2" y="2" />
            <rect fill={`url(#${id('chip')})`} height={h} rx={r} width={w} />
            <path
                d={`M0 ${h * 0.34}H${w * 0.34}M0 ${h * 0.66}H${w * 0.34}M${w * 0.66} ${h * 0.34}H${w}M${w * 0.66} ${h * 0.66}H${w}M${w * 0.34} 0V${h}M${w * 0.66} 0V${h}M${w * 0.34} ${h * 0.5}H${w * 0.66}`}
                fill="none"
                stroke="#55555c"
                strokeWidth="3"
            />
            <rect fill="none" height={h * 0.44} rx="10" stroke="#55555c" strokeWidth="3" width={w * 0.16} x={w * 0.42} y={h * 0.28} />
            <rect fill="none" height={h} rx={r} stroke="#2b2b30" strokeWidth="3" width={w} />
            <rect fill="#fff" fillOpacity=".18" height={h * 0.4} rx={r - 6} width={w - 12} x="6" y="6" />
        </g>
    );
};

const Contactless = ({ id, x, y }: { id: (name: string) => string; x: number; y: number }) => {
    const a = (38 * Math.PI) / 180;
    return (
        <g transform={`translate(${x} ${y}) scale(.9) translate(${-x} ${-y})`}>
            {[22, 40, 58, 76].map((rr, i) => (
                <path
                    d={`M${(x + rr * Math.cos(-a)).toFixed(1)} ${(y + rr * Math.sin(-a)).toFixed(1)}A${rr} ${rr} 0 0 1 ${(x + rr * Math.cos(a)).toFixed(1)} ${(y + rr * Math.sin(a)).toFixed(1)}`}
                    fill="none"
                    key={rr}
                    opacity={0.85 - i * 0.08}
                    stroke={`url(#${id('silverH')})`}
                    strokeLinecap="round"
                    strokeWidth="9"
                />
            ))}
        </g>
    );
};

const SmallMark = ({ id, x, y, s }: { id: (name: string) => string; x: number; y: number; s: number }) => (
    <g transform={`translate(${x} ${y}) scale(${s / 120}) translate(3 0)`}>
        <path d="M30 100V20H70A20 20 0 0 1 70 60H30" fill="none" stroke={`url(#${id('silver')})`} strokeLinecap="round" strokeLinejoin="round" strokeWidth="9" />
        {P_NODES.map(([a, b]) => <circle cx={a} cy={b} fill={`url(#${id('silver')})`} key={`${a}-${b}`} r="8" />)}
    </g>
);

// Engraved type: a dark cut under polished silver.
const Engraved = ({ id, x, y, size, weight = 600, anchor = 'start', spacing = 0, fill, mono = false, children }: {
    id: (name: string) => string;
    x: number;
    y: number;
    size: number;
    weight?: 300 | 400 | 600;
    anchor?: 'start' | 'end';
    spacing?: number;
    fill?: string;
    mono?: boolean;
    children: ReactNode;
}) => {
    const common = { fontFamily: mono ? MONO : SANS, fontSize: size, fontWeight: mono ? 400 : weight, letterSpacing: spacing, textAnchor: anchor, x };
    return (
        <>
            <text {...common} fill="#000" fillOpacity=".7" y={y + 2.5}>{children}</text>
            <text {...common} fill={fill ?? `url(#${id('silver')})`} y={y}>{children}</text>
        </>
    );
};

const MetalArt = ({ variant, address = '' }: MetalArtProps) => {
    const raw = useId().replace(/[^a-zA-Z0-9_-]/g, '');
    const id = (name: string) => `mc${raw}-${name}`;
    return (
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice" viewBox={`0 0 ${W} ${H}`}>
            <Defs id={id} />
            <g clipPath={`url(#${id('card')})`}>
                {variant === 'agent' ? (
                    <>
                        <Metal id={id} red />
                        <Lattice id={id} reverse white />
                    </>
                ) : (
                    <Metal id={id} />
                )}
                {variant === 'account' ? (
                    <>
                        <Lattice id={id} reverse />
                        <BigP c={130} id={id} x0={1080} y0={300} />
                        <Chip id={id} x={1300} y={620} />
                    </>
                ) : null}
                {variant === 'front' ? (
                    <>
                        <Lattice id={id} />
                        <BigP c={150} id={id} x0={600} y0={240} />
                        <Chip id={id} x={170} y={372} />
                        <Contactless id={id} x={452} y={462} />
                        <Engraved anchor="end" id={id} size={104} spacing={-2} x={1580} y={206}>Philae<tspan fill={`url(#${id('enamel')})`}>Pay</tspan></Engraved>
                        <Engraved anchor="end" id={id} size={56} spacing={1} weight={300} x={1580} y={280}>post-quantum</Engraved>
                        <Engraved id={id} mono size={58} spacing={4} x={150} y={966}>{cardAddress(address)}</Engraved>
                        <Engraved anchor="end" id={id} size={128} spacing={-1} x={1580} y={930}>tUSD8</Engraved>
                        <Engraved anchor="end" id={id} size={46} spacing={1} weight={400} x={1580} y={1000}>on Aevum</Engraved>
                    </>
                ) : null}
                {variant === 'back' ? (
                    <>
                        <rect fill="#050506" height="150" width={W} x="0" y="120" />
                        <rect fill="#da291c" height="4" width={W} x="0" y="268" />
                        <g transform="translate(1290 560)">
                            <rect fill={`url(#${id('holo')})`} height="180" opacity=".85" rx="18" width="300" />
                            <rect fill="none" height="180" rx="18" stroke="#fff" strokeOpacity=".5" strokeWidth="2" width="300" />
                            {Array.from({ length: 28 }, (_, k) => <circle cx={30 + (k % 7) * 40} cy={30 + Math.floor(k / 7) * 40} fill="#fff" fillOpacity=".7" key={k} r="4" />)}
                            <path d="M70 150V30H150A40 40 0 0 1 150 110H70" fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round" strokeOpacity=".9" strokeWidth="8" />
                        </g>
                        <Engraved fill="#9a9aa2" id={id} size={30} spacing={6} x={150} y={400}>ACCOUNT</Engraved>
                        <Engraved id={id} mono size={92} spacing={4} x={150} y={520}>{cardAddress(address)}</Engraved>
                        <Engraved fill="#9a9aa2" id={id} size={30} spacing={6} x={150} y={610}>SIGNED WITH</Engraved>
                        <Engraved id={id} size={58} spacing={2} weight={400} x={150} y={680}>ML-DSA-65</Engraved>
                        <Engraved fill="#c9c9d0" id={id} size={34} weight={400} x={150} y={800}>Money leaves this account only with your ML-DSA-65 signature, checked on Aevum.</Engraved>
                        <Engraved fill="#c9c9d0" id={id} size={34} weight={400} x={150} y={852}>Your brake key can freeze it from the app at any time.</Engraved>
                        <Engraved fill="#8a8a92" id={id} size={30} spacing={1} weight={400} x={150} y={980}>Testnet · test tUSD8 only · an account card, not a payment card</Engraved>
                        <SmallMark id={id} s={110} x={1470} y={880} />
                    </>
                ) : null}
                <Edge id={id} />
            </g>
        </svg>
    );
};

export { MetalArt };
