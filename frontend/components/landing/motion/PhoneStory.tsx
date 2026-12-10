'use client';

import { useEffect, useRef, useState } from 'react';

export type Step = {
    image: string;
    alt: string;
    title: string;
    body: string;
    // focus box on the 430 x 932 screen
    focus: [number, number, number, number];
    zoom: number;
};

// A pinned phone: each step swaps to the real app screen and pushes in on the part it talks about.
export function PhoneStory({ steps }: { steps: Step[] }) {
    const outer = useRef<HTMLDivElement>(null);
    const [active, setActive] = useState(0);

    useEffect(() => {
        const onScroll = () => {
            const element = outer.current;
            if (!element) {
                return;
            }
            const rect = element.getBoundingClientRect();
            const total = rect.height - window.innerHeight;
            const progress = Math.min(0.999, Math.max(0, -rect.top / Math.max(1, total)));
            setActive(Math.floor(progress * steps.length));
        };
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll);
        return () => {
            window.removeEventListener('scroll', onScroll);
            window.removeEventListener('resize', onScroll);
        };
    }, [steps.length]);

    const step = steps[active];
    const [x, y, w, h] = step.focus;
    const originX = ((x + w / 2) / 430) * 100;
    const originY = ((y + h / 2) / 932) * 100;

    return (
        <div className="relative" ref={outer} style={{ height: `${steps.length * 85 + 40}vh` }}>
            <div className="sticky top-[64px] flex h-[calc(100vh-64px)] items-center">
                <div className="grid w-full grid-cols-[minmax(0,1fr)_360px] items-center gap-72 max-[980px]:grid-cols-[minmax(0,1fr)] max-[980px]:gap-24">
                    <ol className="flex flex-col gap-28">
                        {steps.map((item, index) => (
                            <li className={`pp-step ${index === active ? 'on' : ''}`} key={item.title}>
                                <span className="font-mono text-[12px] text-red">{String(index + 1).padStart(2, '0')}</span>
                                <h3 className="text-[24px] font-[300] leading-[30px] text-ink">{item.title}</h3>
                                <p className="text-[15px] leading-[24px] text-soft">{item.body}</p>
                            </li>
                        ))}
                    </ol>
                    <div className="pp-horizon relative flex justify-center max-[980px]:hidden">
                        <div className="relative h-[780px] w-[360px] overflow-hidden rounded-[44px] bg-canvas shadow-[inset_0_0_0_1px_var(--pp-outline)]">
                            {steps.map((item, index) => (
                                <div
                                    className="absolute inset-[8px] overflow-hidden rounded-[38px] transition-[opacity,transform] duration-700 ease-[cubic-bezier(.65,0,.35,1)]"
                                    key={item.image}
                                    style={{
                                        opacity: index === active ? 1 : 0,
                                        transform: index === active ? `scale(${item.zoom})` : 'scale(1)',
                                        transformOrigin: `${originX}% ${originY}%`,
                                    }}
                                >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img alt={item.alt} className="h-full w-full object-cover object-top" src={item.image} />
                                    <span
                                        className="pp-focus absolute rounded-[8px]"
                                        key={`${item.image}-${active}`}
                                        style={{ left: `${(x / 430) * 100}%`, top: `${(y / 932) * 100}%`, width: `${(w / 430) * 100}%`, height: `${(h / 932) * 100}%` }}
                                    />
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
