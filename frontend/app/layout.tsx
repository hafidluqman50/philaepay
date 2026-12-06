import type { Metadata } from 'next';
import type React from 'react';
import { Providers } from './providers';
import './globals.css';

export const metadata: Metadata = {
    title: 'PhilaePay',
    description: 'Stablecoin payments you and your AI agent can actually read.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en">
            <body><Providers>{children}</Providers></body>
        </html>
    );
}
