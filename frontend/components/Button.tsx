import { cva } from 'class-variance-authority';
import type React from 'react';

interface ButtonProps {
    tone?: 'primary' | 'ghost' | 'white';
    children: React.ReactNode;
    onClick?: () => void;
    type?: 'button' | 'submit';
    className?: string;
    disabled?: boolean;
    loading?: boolean;
}

const buttonStyle = cva(
    'min-h-48 px-16 rounded-button font-[600] text-[14px] tracking-[.4px] flex items-center justify-center gap-8 transition active:scale-[.97] disabled:active:scale-100',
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

const Button = ({ tone, children, onClick, type = 'button', className, disabled = false, loading = false }: ButtonProps) => {
    const inactive = disabled || loading;

    return (
        <button
            aria-busy={loading}
            className={`${buttonStyle({ tone })}${className ? ` ${className}` : ''}${inactive ? ' cursor-not-allowed opacity-60' : ''}`}
            disabled={inactive}
            onClick={onClick}
            type={type}
        >
            {loading ? <span aria-hidden className="spin h-[14px] w-[14px] rounded-pill border-2 border-white/40 border-t-white" /> : null}
            {children}
        </button>
    );
};

export { Button };
