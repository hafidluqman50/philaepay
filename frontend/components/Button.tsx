import type React from 'react';
import { cva } from 'class-variance-authority';

interface ButtonProps {
    tone?: 'primary' | 'ghost' | 'white';
    children: React.ReactNode;
    onClick?: () => void;
    type?: 'button' | 'submit';
    className?: string;
}

const buttonStyle = cva(
    'min-h-48 px-16 rounded-button font-[600] text-[14px] tracking-[.4px] flex items-center justify-center gap-8 transition active:scale-[.97]',
    {
        variants: {
            tone: {
                primary: 'bg-red text-white hover:bg-red-hover',
                ghost: 'bg-transparent text-ink ring-1 ring-inset ring-outline hover:bg-surface',
                white: 'bg-white text-canvas',
            },
        },
        defaultVariants: { tone: 'primary' },
    },
);

const Button = ({ tone, children, onClick, type = 'button', className }: ButtonProps) => (
    <button className={buttonStyle({ tone }) + (className ? ` ${className}` : '')} onClick={onClick} type={type}>
        {children}
    </button>
);

export { Button };
