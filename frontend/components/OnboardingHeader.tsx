'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const flows = [
    [
        { path: '/app/onboarding/email', back: '/app/welcome' },
        { path: '/app/onboarding/code', back: '/app/onboarding/email' },
        { path: '/app/onboarding/seed', back: '/app/onboarding/code' },
        { path: '/app/onboarding/quiz', back: '/app/onboarding/seed' },
        { path: '/app/onboarding/password', back: '/app/onboarding/quiz' },
    ],
    [
        { path: '/app/onboarding/import', back: '/app/welcome' },
        { path: '/app/onboarding/restore', back: '/app/onboarding/import' },
    ],
];

export function OnboardingHeader() {
    const pathname = usePathname();
    const flow = flows.find((steps) => steps.some((step) => step.path === pathname));

    if (!flow) {
        return null;
    }

    const index = flow.findIndex((step) => step.path === pathname);

    return (
        <div className="fixed left-1/2 top-0 z-20 flex w-full max-w-[390px] -translate-x-1/2 items-center justify-between p-[24px_22px_0]">
            <Link className="flex min-h-[36px] items-center rounded-button px-12 font-[600] text-[14px] text-ink ring-1 ring-inset ring-outline" href={flow[index].back}>
                ← Back
            </Link>
            <div className="flex gap-[6px]">
                {flow.map((step, dotIndex) => (
                    <span
                        key={step.path}
                        className={`h-[4px] rounded-pill transition-[width,background-color] duration-300 ${dotIndex <= index ? 'bg-red' : 'bg-surface'}`}
                        style={{ width: dotIndex === index ? 22 : 8 }}
                    />
                ))}
            </div>
        </div>
    );
}
