'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { micros } from '@/components/pay/money';
import { PayConfirmSheet } from '@/components/pay/PayConfirmSheet';
import { findPayee, toPayeeTarget } from '@/components/pay/payees';
import { Screen } from '@/components/Screen';
import { PageSkeleton } from '@/components/state/PageSkeleton';
import { useAuthGuard } from '@/hooks/useAuth';
import { useAccount, usePayees } from '@/hooks/queries';
import { usePageState } from '@/hooks/usePageState';
import { formatToken } from '@/lib/format';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'];

const initialAmount = (value: string | null): string => {
    if (!value) {
        return '';
    }
    const cleaned = value.replace(/[^\d.]/g, '');
    const [whole = '', ...rest] = cleaned.split('.');
    const fraction = rest.join('').slice(0, 6);
    const normalized = fraction ? `${whole || '0'}.${fraction}` : whole;
    return Number(normalized) > 0 ? normalized : '';
};

const AmountFlow = () => {
    const ready = useAuthGuard();
    const router = useRouter();
    const params = useSearchParams();
    const account = useAccount();
    const payees = usePayees();
    // `pay` decides for itself here: the amount page has no empty state, so the
    // payee lookup drives the page and the balance has its own inline error.
    const state = usePageState(payees);
    const accountState = usePageState(account);
    const targets = useMemo(() => (state.kind === 'ready' ? state.data : []).map(toPayeeTarget), [state]);
    const payeeKey = params.get('payee');
    const payeeAddress = params.get('addr');
    const amountParam = params.get('amount');
    const payee = findPayee(targets, payeeKey, payeeAddress);
    const settled = payeeKey === 'address' || state.kind !== 'loading';
    const [value, setValue] = useState(() => initialAmount(amountParam));
    const [open, setOpen] = useState(false);

    useEffect(() => {
        if (amountParam) {
            setValue(initialAmount(amountParam));
        }
    }, [amountParam]);

    useEffect(() => {
        if (ready && settled && !payee) {
            router.replace('/app/pay');
        }
    }, [ready, settled, payee, router]);

    // Loading: the keypad renders with the real layout.
    if (!ready || state.kind === 'loading') {
        return <PageSkeleton variant="amount" />;
    }

    if (!payee) {
        // Either the shop list failed or this payee is unknown; the effect above
        // sends both back to the hub, which owns the full-page error. Rendering
        // the skeleton avoids a blank frame before that navigation runs.
        return <PageSkeleton variant="amount" />;
    }

    const amount = micros(value);
    const balance = accountState.kind === 'ready' ? accountState.data.balance : null;
    const accountAddress = accountState.kind === 'ready' ? accountState.data.address : '';
    // Error is inline above the button (§3.4): the keypad stays usable.
    const inlineError = accountState.kind === 'error'
        ? accountState
        : state.kind === 'error'
          ? { message: 'Shops could not load. An address still works.', retry: state.retry }
          : null;
    const over = balance !== null && amount > balance;
    const canContinue = balance !== null && amount > 0 && amount <= balance;
    const note = balance === null
        ? accountState.kind === 'error' ? 'Balance unavailable' : 'Reading your balance…'
        : over
          ? `More than your balance of ${formatToken(balance)}`
          : `Balance ${formatToken(balance)}`;

    const press = (key: string) => {
        setValue((current) => {
            if (key === '⌫') {
                return current.slice(0, -1);
            }
            if (key === '.') {
                return current.includes('.') ? current : `${current || '0'}.`;
            }
            const decimal = current.indexOf('.');
            if (decimal >= 0 && current.length - decimal > 3) {
                return current;
            }
            if (current === '0') {
                return key;
            }
            return current.length < 7 ? current + key : current;
        });
    };

    return (
        <Screen nav={false}>
            <div className="flex h-full flex-col gap-12 px-22 pt-24 pb-28">
                <div className="row">
                    <Link className="b bg" href="/app/pay" style={{ minHeight: 36, padding: '0 12px' }}>← Back</Link>
                    <span className="ey">Pay</span>
                </div>

                <div className="flex items-center gap-12 py-6">
                    <span className="flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-card bg-surface text-[18px] font-[600]">{payee.initial}</span>
                    <span className="min-w-0 flex-1">
                        <span className="block text-[17px] font-[600]">{payee.name}</span>
                        <span className="block text-[13px] text-muted">
                            {payee.kind === 'merchant' ? `Registered shop #${payee.merchantId}` : 'Aevum address · cannot be undone'}
                        </span>
                    </span>
                    {payee.kind === 'merchant' ? <span className="ok">Receipts</span> : <span className="no">No receipt</span>}
                </div>

                <div className="pt-10 text-center">
                    <div className="text-[56px] font-[300] leading-[1.1]" style={{ color: value ? '#fff' : '#666' }}>
                        {value || '0'}
                        <span className="text-[16px] font-[400] text-muted"> tUSD8</span>
                    </div>
                    <div className={`mt-4 text-[13px] ${over ? 'text-red-text' : 'text-muted'}`}>{note}</div>
                </div>

                <div className="flex-1" />

                <div className="grid grid-cols-3 gap-4">
                    {KEYS.map((key) => (
                        <button
                            aria-label={key === '⌫' ? 'Delete' : key}
                            className="key"
                            key={key}
                            onClick={() => press(key)}
                            type="button"
                        >
                            {key}
                        </button>
                    ))}
                </div>

                {inlineError ? (
                    <div className="flex items-center justify-between gap-8 rounded-card bg-surface px-14 py-10 text-[13px] leading-[1.45] text-red-text">
                        <span className="min-w-0 flex-1">{inlineError.message}</span>
                        <button className="shrink-0 cursor-pointer border-0 bg-transparent p-0 font-[600] text-[12px] tracking-[.4px] text-soft" onClick={inlineError.retry} type="button">
                            Retry
                        </button>
                    </div>
                ) : null}

                <button
                    className="b bp"
                    disabled={!canContinue}
                    onClick={() => setOpen(true)}
                    style={{ opacity: canContinue ? 1 : 0.4 }}
                    type="button"
                >
                    Continue
                </button>
            </div>

            <PayConfirmSheet
                amount={amount}
                account={accountAddress}
                balance={balance ?? 0}
                onClose={() => setOpen(false)}
                open={open}
                payee={payee}
            />
        </Screen>
    );
};

export default function AmountPage() {
    return (
        <Suspense fallback={<PageSkeleton variant="amount" />}>
            <AmountFlow />
        </Suspense>
    );
}
