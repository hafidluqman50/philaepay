'use client';

import { passwordChecks } from '@/lib/password';

export function PasswordRules({ value }: { value: string }) {
    return (
        <div className="grid grid-cols-2 gap-x-10 gap-y-4">
            {passwordChecks(value).map((check) => (
                <div key={check.key} className={`text-[11px] leading-[1.3] ${check.ok ? 'text-green-text' : 'text-muted'}`}>
                    {check.ok ? '✓' : '○'} {check.label}
                </div>
            ))}
        </div>
    );
}
