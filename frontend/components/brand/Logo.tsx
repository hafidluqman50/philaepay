// The PhilaePay mark: a red tile with a "P" drawn as a lattice path, same geometry as the film.
const NODES: [number, number][] = [
    [30, 100],
    [30, 20],
    [70, 20],
    [90, 40],
    [70, 60],
    [30, 60],
];

type MarkProps = {
    size?: number;
    animate?: boolean;
    title?: string;
};

export function LogoMark({ size = 28, animate = false, title }: MarkProps) {
    return (
        <svg aria-hidden={title ? undefined : true} className={animate ? 'pp-mark-draw' : undefined} height={size} role={title ? 'img' : undefined} viewBox="0 0 120 120" width={size}>
            {title ? <title>{title}</title> : null}
            <rect fill="var(--pp-red)" height="120" rx="28" width="120" />
            <g transform="translate(3 0)">
                <path className="pp-mark-path" d="M30 100V20H70A20 20 0 0 1 70 60H30" fill="none" pathLength={1} stroke="#fff" strokeLinecap="round" strokeLinejoin="round" strokeWidth={9} />
                {NODES.map(([x, y], index) => (
                    <circle className="pp-mark-node" cx={x} cy={y} fill="#fff" key={`${x}-${y}`} r={8} style={{ animationDelay: `${0.35 + index * 0.08}s` }} />
                ))}
            </g>
        </svg>
    );
}

type LogoProps = {
    size?: number;
    animate?: boolean;
    className?: string;
};

export function Logo({ size = 28, animate = false, className = '' }: LogoProps) {
    return (
        <span className={`inline-flex items-center gap-10 text-[18px] font-[600] leading-none text-ink ${className}`}>
            <LogoMark animate={animate} size={size} />
            <span>
                Philae<span className="text-red">Pay</span>
            </span>
        </span>
    );
}
