'use client';

import { useEffect, useState } from 'react';
import { useInView } from './useInView';

const HEX = '0123456789abcdef';
const KEY = ['04a1f39c', '7be2d018', '55c3a9e4', '0f6b21d7', '93ce4a58', 'b16e0f32', 'd8a47c91', '2e5f9e3c'];

// The film's attack, played once: an ECDSA key is broken, then the same move fails on PhilaePay.
// phase: 0 idle, 1 typing the attack, 2 scrambling, 3 key recovered, 4 not on PhilaePay
export function Threat() {
    const { ref, seen } = useInView<HTMLDivElement>(0.35);
    const [phase, setPhase] = useState(0);
    const [tick, setTick] = useState(0);

    useEffect(() => {
        if (!seen) {
            return;
        }
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            setPhase(4);
            return;
        }
        const timers = [
            window.setTimeout(() => setPhase(1), 200),
            window.setTimeout(() => setPhase(2), 1900),
            window.setTimeout(() => setPhase(3), 3300),
            window.setTimeout(() => setPhase(4), 5200),
        ];
        return () => timers.forEach((timer) => window.clearTimeout(timer));
    }, [seen]);

    useEffect(() => {
        if (phase !== 2) {
            return;
        }
        const interval = window.setInterval(() => setTick((value) => value + 1), 70);
        return () => window.clearInterval(interval);
    }, [phase]);

    const command = '> shor --curve secp256k1 --pubkey 0x04a1…9e3c';
    const typed = phase >= 1 ? command : '';
    const words = KEY.map((word, index) =>
        phase === 2 && (index + tick) % 3 === 0 ? Array.from(word, (_, k) => HEX[(k * 7 + tick * 3 + index) % 16]).join('') : word,
    );
    const broken = phase >= 3;
    const balance = broken ? '0.00' : '1,240.00';

    return (
        <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] items-stretch gap-24 max-[980px]:grid-cols-[minmax(0,1fr)]" ref={ref}>
            <div className={`pp-threat-card flex flex-col justify-between gap-24 rounded-card p-24 ${broken ? 'broken' : ''}`}>
                <div className="flex items-center justify-between font-mono text-[12px] tracking-[.6px] text-muted">
                    <span>WALLET · ECDSA</span>
                    <span>secp256k1</span>
                </div>
                <div className="grid grid-cols-4 gap-x-12 gap-y-4 font-mono text-[14px]">
                    {words.map((word, index) => (
                        <span className={phase >= 2 && index < 4 ? 'text-red-text' : 'text-soft'} key={KEY[index]}>
                            {word}
                        </span>
                    ))}
                </div>
                <div className="flex items-end justify-between">
                    <span className="text-[12px] font-[600] uppercase tracking-[.6px] text-muted">Balance</span>
                    <span className={`text-[40px] font-[300] leading-none ${broken ? 'text-red-text' : 'text-ink'}`}>
                        {balance} <span className="text-[14px] text-muted">USDC</span>
                    </span>
                </div>
                <div className="flex flex-col gap-8 border-t border-hairline pt-16 font-mono text-[13px]">
                    <span className="text-muted">quantum computer · Shor&apos;s algorithm</span>
                    <span className="text-soft">
                        {typed}
                        {phase === 1 ? <span className="pp-caret" /> : null}
                    </span>
                    {broken ? <span className="pp-glitch text-red-text">PRIVATE KEY RECOVERED</span> : null}
                </div>
            </div>
            <div className={`pp-safe-card flex flex-col justify-between gap-24 rounded-card p-24 ${phase >= 4 ? 'on' : ''}`}>
                <div className="flex items-center justify-between font-mono text-[12px] tracking-[.6px] text-muted">
                    <span>PHILAEPAY ACCOUNT</span>
                    <span>ML-DSA-65 · FIPS 204</span>
                </div>
                <div className="text-[40px] font-[300] leading-[46px] tracking-[-.4px] max-[640px]:text-[30px] max-[640px]:leading-[36px]">Not on PhilaePay.</div>
                <p className="text-[15px] leading-[24px] text-soft">
                    Your account is owned by an ML-DSA-65 key, a lattice-based signature built to resist quantum attacks. Aevum checks it on-chain before any money
                    moves. There is no ECDSA key that can move it.
                </p>
                <div className="font-mono text-[13px] text-green-text">✓ ML-DSA-65 signature verified on Aevum</div>
            </div>
        </div>
    );
}
