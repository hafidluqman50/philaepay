import type React from 'react';
import { AppNav } from '@/components/AppNav';
import { OnboardingHeader } from '@/components/OnboardingHeader';

export default function AppLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            {children}
            <OnboardingHeader />
            <AppNav />
        </>
    );
}
