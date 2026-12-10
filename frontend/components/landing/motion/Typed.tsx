'use client';

import { useEffect, useState } from 'react';
import { useInView } from './useInView';

type TypedProps = {
    text: string;
    className?: string;
    speed?: number;
    delay?: number;
    onDone?: () => void;
};

// Types a line once it is on screen. Without motion it shows the whole line at once.
export function Typed({ text, className = '', speed = 34, delay = 0, onDone }: TypedProps) {
    const { ref, seen } = useInView<HTMLSpanElement>(0.5);
    const [count, setCount] = useState(0);

    useEffect(() => {
        if (!seen) {
            return;
        }
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            setCount(text.length);
            onDone?.();
            return;
        }
        let index = 0;
        let timer = 0;
        const start = window.setTimeout(function tick() {
            index += 1;
            setCount(index);
            if (index < text.length) {
                timer = window.setTimeout(tick, 1000 / speed);
            } else {
                onDone?.();
            }
        }, delay * 1000);
        return () => {
            window.clearTimeout(start);
            window.clearTimeout(timer);
        };
    }, [seen, text, speed, delay, onDone]);

    return (
        <span aria-label={text} className={className} ref={ref}>
            <span aria-hidden="true">{text.slice(0, count)}</span>
            <span aria-hidden="true" className={`pp-caret ${count >= text.length ? 'done' : ''}`} />
        </span>
    );
}
