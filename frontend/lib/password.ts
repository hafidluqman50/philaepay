export type PasswordCheck = {
    key: string;
    label: string;
    ok: boolean;
};

export function passwordChecks(value: string): PasswordCheck[] {
    return [
        { key: 'length', label: 'At least 12 characters', ok: value.length >= 12 },
        { key: 'lower', label: 'One lowercase letter', ok: /[a-z]/.test(value) },
        { key: 'upper', label: 'One uppercase letter', ok: /[A-Z]/.test(value) },
        { key: 'number', label: 'One number', ok: /\d/.test(value) },
        { key: 'symbol', label: 'One symbol', ok: /[^A-Za-z0-9\s]/.test(value) },
    ];
}

export function passwordResult(value: string) {
    const checks = passwordChecks(value);
    const passed = checks.filter((check) => check.ok).length;
    return {
        checks,
        ok: passed === checks.length,
        score: passed,
        level: Math.min(4, Math.ceil((passed / checks.length) * 4)),
        remaining: checks.filter((check) => !check.ok).map((check) => check.label),
    };
}
