'use client';

import { useEffect, useRef } from 'react';

// The ML-DSA lattice from the film: dots on a sphere, lit red, turning slowly.
export function Lattice({ className = '' }: { className?: string }) {
    const ref = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = ref.current;
        const context = canvas?.getContext('2d');
        if (!canvas || !context) {
            return;
        }
        const points: number[][] = [];
        const count = 1400;
        for (let i = 0; i < count; i += 1) {
            const y = 1 - (i / (count - 1)) * 2;
            const r = Math.sqrt(1 - y * y);
            const th = i * 2.399963;
            points.push([Math.cos(th) * r, y, Math.sin(th) * r]);
        }
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        let frame = 0;
        let visible = true;
        const observer = new IntersectionObserver((entries) => {
            visible = entries.some((entry) => entry.isIntersecting);
        });
        observer.observe(canvas);

        const draw = (time: number) => {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const w = canvas.clientWidth;
            const h = canvas.clientHeight;
            if (canvas.width !== Math.round(w * dpr)) {
                canvas.width = Math.round(w * dpr);
                canvas.height = Math.round(h * dpr);
            }
            context.setTransform(dpr, 0, 0, dpr, 0, 0);
            context.clearRect(0, 0, w, h);
            const cx = w / 2;
            const cy = h / 2;
            const radius = Math.min(w, h) * 0.46;
            const scroll = Math.min(1, window.scrollY / 900);
            const a = time * 0.00012 + scroll * 1.2;
            const tilt = -0.35;
            const glow = context.createRadialGradient(cx, cy, radius * 0.1, cx, cy, Math.min(w, h) / 2);
            glow.addColorStop(0, 'rgba(218,41,28,0.22)');
            glow.addColorStop(1, 'rgba(218,41,28,0)');
            context.fillStyle = glow;
            context.fillRect(0, 0, w, h);
            for (const [x0, y0, z0] of points) {
                const x1 = x0 * Math.cos(a) + z0 * Math.sin(a);
                const z1 = -x0 * Math.sin(a) + z0 * Math.cos(a);
                const y1 = y0 * Math.cos(tilt) - z1 * Math.sin(tilt);
                const z2 = y0 * Math.sin(tilt) + z1 * Math.cos(tilt);
                const depth = (z2 + 1) / 2;
                const size = 0.6 + depth * 1.3;
                context.fillStyle = `rgba(${Math.round(180 + depth * 75)},${Math.round(60 + depth * 60)},${Math.round(50 + depth * 50)},${0.15 + depth * 0.75})`;
                context.fillRect(cx + x1 * radius - size / 2, cy + y1 * radius - size / 2, size, size);
            }
            if (!still) {
                frame = window.requestAnimationFrame((next) => (visible ? draw(next) : idle()));
            }
        };
        const idle = () => {
            frame = window.requestAnimationFrame((next) => (visible ? draw(next) : idle()));
        };
        draw(0);

        return () => {
            window.cancelAnimationFrame(frame);
            observer.disconnect();
        };
    }, []);

    return <canvas aria-hidden="true" className={className} ref={ref} />;
}
