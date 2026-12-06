'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMemo } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Screen } from '@/components/Screen';
import { useAuthGuard } from '@/hooks/useAuth';
import { usePayees } from '@/hooks/queries';
import { formatAmount } from '@/lib/format';

export default function MerchantQr() {
    const ready = useAuthGuard();
    const params = useParams<{ id: string }>();
    const payees = usePayees();
    const merchantId = Number(params.id);
    const payee = useMemo(
        () => (payees.data ?? []).find((item) => item.merchantId === merchantId) ?? null,
        [payees.data, merchantId],
    );

    if (!ready) {
        return null;
    }

    const amount = payee ? (payee.amount / 1_000_000).toFixed(3).replace(/\.?0+$/, '') : '';
    const value = payee
        ? `philaepay:pay?address=${payee.to}&merchantId=${payee.merchantId}${amount ? `&amount=${amount}` : ''}`
        : 'philaepay:pay';

    return (
        <Screen nav={false}>
            <div className="flex min-h-screen flex-col gap-16 px-22 pt-24 pb-32">
                <div className="row">
                    <Link className="b bg" href="/app/pay" style={{ minHeight: 36, padding: '0 12px' }}>← Back</Link>
                    <span className="ey">Merchant QR</span>
                </div>

                {payee ? (
                    <div className="stg flex flex-col gap-16">
                        <div>
                            <h1 className="h1">{payee.name}</h1>
                            <p className="mt-6 text-[14px] leading-[1.5] text-muted">
                                {amount ? `Requesting ${formatAmount(payee.amount, 3)} tUSD8` : 'Scan to pay this merchant'}
                            </p>
                        </div>

                        <div className="self-center rounded-card bg-white p-18">
                            <QRCodeSVG
                                aria-label={`Payment QR for ${payee.name}`}
                                bgColor="#ffffff"
                                fgColor="#181818"
                                level="M"
                                marginSize={0}
                                size={220}
                                value={value}
                            />
                        </div>

                        <div className="rounded-card bg-surface px-16 py-14">
                            <div className="font-[600] text-[12px] uppercase tracking-[.6px] text-muted">Merchant</div>
                            <div className="mt-6 flex items-center justify-between gap-12">
                                <span className="font-[600] text-[15px]">{payee.name}</span>
                                <span className="font-mono text-[12px] text-muted">#{payee.merchantId}</span>
                            </div>
                            <div className="mt-4 font-mono text-[12px] text-muted">{payee.to}</div>
                        </div>

                        <div className="text-[13px] leading-[1.5] text-muted">
                            Scan this from PhilaePay on another device, or screenshot it and use Upload QR image.
                        </div>
                    </div>
                ) : (
                    <div className="rounded-card bg-surface p-16 text-[14px] leading-[1.5] text-muted">
                        This merchant is not in the current account’s payee list.
                    </div>
                )}
            </div>
        </Screen>
    );
}
