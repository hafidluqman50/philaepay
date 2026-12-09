import type React from 'react';
import { Screen } from '@/components/Screen';

/**
 * The loading state from `docs/plans/0008-transaction-states.md` §3.2.
 *
 * A skeleton renders the page's real layout with grey blocks, so a slow query
 * never shows a blank frame and the content does not jump when it arrives. The
 * blocks use the existing `bg-surface` / `bg-sheet` tokens and the `.stg`
 * staggered fade from `motion.css`; no new colour, radius or shadow is added.
 */
export type SkeletonVariant =
    | 'home'
    | 'statement'
    | 'bills'
    | 'agent'
    | 'pay'
    | 'amount'
    | 'scan'
    | 'receive'
    | 'receipt';

type Tone = 'surface' | 'sheet';
type Round = 'mini' | 'card' | 'bigcard' | 'pill';

const ROUND: Record<Round, string> = {
    mini: 'rounded-mini',
    card: 'rounded-card',
    bigcard: 'rounded-bigcard',
    pill: 'rounded-pill',
};

export const SkeletonBlock = ({
    w = '100%',
    h = 12,
    tone = 'surface',
    round = 'mini',
    className = '',
}: {
    w?: number | string;
    h?: number;
    tone?: Tone;
    round?: Round;
    className?: string;
}) => (
    <span
        aria-hidden="true"
        className={`block ${tone === 'surface' ? 'bg-surface' : 'bg-sheet'} ${ROUND[round]} ${className}`}
        style={{ height: h, width: w }}
    />
);

/** A list row: two stacked lines on the left, one value on the right. */
const ListRow = ({ width = '46%', value = 56 }: { width?: string; value?: number }) => (
    <div className="flex items-center justify-between gap-12 border-b border-hairline py-14">
        <span className="flex min-w-0 flex-1 flex-col gap-6">
            <SkeletonBlock h={14} w={width} />
            <SkeletonBlock h={11} w="32%" />
        </span>
        <SkeletonBlock h={14} w={value} />
    </div>
);

const Head = ({ right = 64, rightHeight = 12 }: { right?: number; rightHeight?: number }) => (
    <div className="flex items-center justify-between gap-12">
        <SkeletonBlock h={18} w={112} />
        <SkeletonBlock h={rightHeight} w={right} />
    </div>
);

/** Rendering counts only, from the §3.4 matrix. No data is invented. */
const times = (count: number, render: (index: number) => React.ReactNode): React.ReactNode[] =>
    Array.from({ length: count }, (_, index) => render(index));

const LAYOUTS: Record<SkeletonVariant, React.ReactNode> = {
    home: (
        <>
            <Head right={48} />
            <SkeletonBlock h={56} round="card" />
            <div className="flex gap-12 overflow-hidden">
                <SkeletonBlock h={186} w={300} round="bigcard" className="shrink-0" />
                <SkeletonBlock h={186} w={300} round="bigcard" className="shrink-0" />
            </div>
            <div className="flex justify-center gap-6">
                <SkeletonBlock h={4} w={18} round="pill" />
                <SkeletonBlock h={4} w={6} round="pill" />
                <SkeletonBlock h={4} w={6} round="pill" />
            </div>
            <SkeletonBlock h={13} w="56%" />
            <div className="grid grid-cols-3 gap-8">
                <SkeletonBlock h={48} round="card" />
                <SkeletonBlock h={48} round="card" />
                <SkeletonBlock h={48} round="card" />
            </div>
            <SkeletonBlock h={12} w={64} />
            <div>{times(5, (index) => <ListRow key={index} width="40%" />)}</div>
        </>
    ),
    statement: (
        <>
            <Head right={72} />
            <SkeletonBlock h={30} w="82%" />
            <div className="grid grid-cols-3 gap-8">
                <SkeletonBlock h={62} round="card" />
                <SkeletonBlock h={62} round="card" />
                <SkeletonBlock h={62} round="card" />
            </div>
            <SkeletonBlock h={6} round="pill" />
            <div>{times(6, (index) => <ListRow key={index} width={`${52 - index * 3}%`} value={64} />)}</div>
            <div className="flex flex-col gap-10 rounded-card bg-surface p-16">
                <SkeletonBlock h={11} w={72} tone="sheet" />
                <SkeletonBlock h={14} w="100%" tone="sheet" />
                <SkeletonBlock h={14} w="86%" tone="sheet" />
            </div>
        </>
    ),
    bills: (
        <>
            <Head right={64} />
            <div className="grid grid-cols-2 gap-8">
                <SkeletonBlock h={72} round="card" />
                <SkeletonBlock h={72} round="card" />
            </div>
            <div className="flex flex-col gap-14">
                {times(4, (index) => (
                    <div key={index} className="flex flex-col gap-8 rounded-card bg-sheet px-16 py-14">
                        <div className="flex items-center justify-between gap-12">
                            <SkeletonBlock h={15} w={`${58 - index * 4}%`} tone="surface" />
                            <SkeletonBlock h={16} w={64} tone="surface" />
                        </div>
                        <div className="flex items-center justify-between gap-12">
                            <SkeletonBlock h={12} w="42%" tone="surface" />
                            <SkeletonBlock h={12} w={54} tone="surface" />
                        </div>
                        <SkeletonBlock h={4} round="pill" tone="surface" />
                    </div>
                ))}
            </div>
        </>
    ),
    agent: (
        <>
            <Head right={88} />
            <SkeletonBlock h={48} round="card" />
            <div className="flex flex-col gap-8">
                <SkeletonBlock h={22} w="88%" />
                <SkeletonBlock h={22} w="64%" />
            </div>
            <div>{times(5, (index) => <ListRow key={index} width={`${50 - index * 2}%`} value={62} />)}</div>
            <div className="flex flex-col gap-10 rounded-card bg-surface px-16 py-14">
                <SkeletonBlock h={11} w={124} tone="sheet" />
                <SkeletonBlock h={14} w="100%" tone="sheet" />
                <SkeletonBlock h={14} w="72%" tone="sheet" />
            </div>
            <SkeletonBlock h={48} round="card" />
        </>
    ),
    pay: (
        <>
            <Head right={44} rightHeight={36} />
            <SkeletonBlock h={32} w="68%" />
            <div className="flex gap-8">
                <SkeletonBlock h={48} round="card" className="flex-1" />
                <SkeletonBlock h={48} w={48} round="card" />
            </div>
            <SkeletonBlock h={12} w={64} />
            <div>{times(4, (index) => <ListRow key={index} width={`${44 - index * 3}%`} value={72} />)}</div>
        </>
    ),
    amount: (
        <>
            <Head right={44} rightHeight={36} />
            <div className="flex items-center gap-12 py-6">
                <SkeletonBlock h={48} w={48} round="card" />
                <span className="flex flex-1 flex-col gap-6">
                    <SkeletonBlock h={17} w="52%" />
                    <SkeletonBlock h={13} w="38%" />
                </span>
                <SkeletonBlock h={20} w={64} round="pill" />
            </div>
            <div className="flex flex-col items-center gap-8 pt-10">
                <SkeletonBlock h={56} w={168} />
                <SkeletonBlock h={13} w={132} />
            </div>
            <div className="flex-1" />
            <div className="grid grid-cols-3 gap-4">
                {times(12, (index) => <SkeletonBlock key={index} h={52} round="card" />)}
            </div>
            <SkeletonBlock h={48} round="card" />
        </>
    ),
    scan: (
        <>
            <Head right={44} rightHeight={36} />
            <SkeletonBlock h={360} round="card" />
            <div className="flex flex-col gap-8">
                <SkeletonBlock h={14} w="100%" />
                <SkeletonBlock h={14} w="84%" />
                <SkeletonBlock h={13} w="46%" />
            </div>
            <div className="flex-1" />
            <SkeletonBlock h={48} round="card" />
        </>
    ),
    receive: (
        <>
            <Head right={44} rightHeight={36} />
            <SkeletonBlock h={32} w="74%" />
            <div className="flex justify-center py-4">
                <SkeletonBlock h={200} w={200} round="card" />
            </div>
            <div className="flex items-center justify-between gap-12 rounded-card bg-surface px-14 py-12">
                <span className="flex flex-1 flex-col gap-6">
                    <SkeletonBlock h={11} w={84} tone="sheet" />
                    <SkeletonBlock h={13} w={112} tone="sheet" />
                </span>
                <SkeletonBlock h={40} w={72} round="card" tone="sheet" />
            </div>
            <SkeletonBlock h={13} w="88%" />
        </>
    ),
    receipt: (
        <>
            <Head right={72} rightHeight={20} />
            <SkeletonBlock h={11} w={104} />
            <SkeletonBlock h={30} w="58%" />
            <SkeletonBlock h={13} w={168} />
            <SkeletonBlock h={52} w={196} />
            <div className="flex flex-col gap-10 rounded-card bg-surface px-16 py-14">
                {times(4, (index) => (
                    <div key={index} className="flex items-center justify-between gap-12">
                        <SkeletonBlock h={13} w={64} tone="sheet" />
                        <SkeletonBlock h={13} w={104} tone="sheet" />
                    </div>
                ))}
            </div>
            <div className="flex flex-col gap-10 rounded-card bg-surface p-16">
                <SkeletonBlock h={16} w="62%" tone="sheet" />
                <SkeletonBlock h={14} w="100%" tone="sheet" />
                <SkeletonBlock h={14} w="82%" tone="sheet" />
            </div>
        </>
    ),
};

const NAV_LESS: SkeletonVariant[] = ['amount', 'scan'];

const PageSkeleton = ({ variant }: { variant: SkeletonVariant }) => (
    <Screen nav={!NAV_LESS.includes(variant)} style={variant === 'agent' ? { background: 'var(--pp-canvas-agent)' } : undefined}>
        <div className="stg flex flex-col gap-14 px-22 pt-24 pb-32">{LAYOUTS[variant]}</div>
    </Screen>
);

export { PageSkeleton };
