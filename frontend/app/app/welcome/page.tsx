import Link from 'next/link';
import { Screen } from '@/components/Screen';

export default function Welcome() {
    return (
        <Screen nav={false}>
            <div className="flex min-h-screen flex-col p-[28px_22px_32px]">
                <div className="font-[600] text-[18px]">
                    Philae<span className="text-red">Pay</span>
                </div>

                                <div className="flex flex-1 items-center justify-center">
                    <div aria-hidden="true" className="relative h-[230px] w-[220px]">
                        <div className="absolute inset-x-0 top-0 h-[26px] rounded-chipcard bg-surface" style={{ boxShadow: 'inset 0 -2px 0 #0d0d0d' }} />
                        <div className="absolute left-[20px] right-[20px] top-[22px] h-[200px] overflow-hidden">
                            <div className="slip flex flex-col gap-8 bg-paper p-[16px_14px] text-paper-ink">
                                <div className="font-[600] text-[13px]">TRANSFER · CONFIRMED</div>
                                <div className="h-px" style={{ backgroundImage: 'repeating-linear-gradient(90deg,#181818 0 4px,transparent 4px 8px)' }} />
                                <div className="flex items-center justify-between gap-8 text-[12px]">
                                    <span>From</span>
                                    <span className="font-mono">0x4c2f…91ab</span>
                                </div>
                                <div className="flex items-center justify-between gap-8 text-[12px]">
                                    <span>To</span>
                                    <span className="font-mono">0x8ad1…20e4</span>
                                </div>
                                <div className="flex items-center justify-between text-[13px] font-[600]">
                                    <span>AMOUNT</span>
                                    <span>0.040 tUSD8</span>
                                </div>
                                <div className="flex items-center justify-between gap-8 text-[12px]">
                                    <span>Time</span>
                                    <span>12:04 · Aevum</span>
                                </div>
                                <div className="text-[10px] font-[600] tracking-[.4px] text-green">✓ SIGNED · ML-DSA-65</div>
                            </div>
                        </div>
                    </div>
                </div>

<div className="stg flex flex-col gap-12">
                    <h1 className="font-[300] text-[36px] leading-[42px] tracking-[-.3px]">Payments you can actually read.</h1>
                    <p className="font-[400] text-[15px] leading-[1.5] text-muted">Every payment to a registered shop carries a receipt on-chain. You and your agent see where the money went.</p>
                    <Link className="mt-12 flex min-h-48 items-center justify-center gap-8 rounded-button bg-red px-16 font-[600] text-[14px] tracking-[.4px] text-white" href="/app/onboarding/seed">
                        Create a new wallet
                    </Link>
                    <Link className="flex min-h-48 items-center justify-center gap-8 rounded-button px-16 font-[600] text-[14px] tracking-[.4px] text-ink ring-1 ring-inset ring-outline transition hover:bg-surface active:scale-[.97]" href="/app/onboarding/import">
                        I have a recovery phrase
                    </Link>
                    <div className="text-center font-[400] text-[12px] text-muted">Aevum testnet · test money only</div>
                </div>
            </div>
        </Screen>
    );
}
