import type { Metadata } from 'next';
import Link from 'next/link';
import { AgentDemo } from '@/components/landing/AgentDemo';
import { Faq } from '@/components/landing/Faq';
import { MerchantForm } from '@/components/landing/MerchantForm';
import { PhoneWelcome } from '@/components/landing/PhoneWelcome';
import {
    body,
    bodyLg,
    btnGhost,
    btnPrimary,
    btnPrimarySm,
    card,
    eyebrow,
    h2,
    h3,
    lead,
    navLink,
    section,
    small,
    tagNo,
    tagOk,
    wrap,
    wordmark,
} from '@/components/landing/ui';

export const metadata: Metadata = {
    title: 'PhilaePay landing page',
    description: 'Stablecoin payments you and your AI agent can actually read.',
};

const heading = 'flex max-w-[760px] flex-col gap-14';

const listRow = 'flex items-center justify-between gap-12 border-b border-[#444] py-12 text-[15px]';

const merchantRow = 'flex items-start justify-between gap-12 border-b border-hairline py-12 text-[15px]';

const agentRow = 'flex justify-between text-[15px]';

export default function Landing() {
    return (
        <div className="min-h-screen bg-canvas font-sans leading-[normal] text-ink tracking-[.16px] subpixel-antialiased">
            <header className="sticky top-0 z-[5] border-b border-hairline bg-[rgba(24,24,24,.92)] backdrop-blur-[8px]">
                <div className={wrap}>
                    <div className="flex h-64 items-center justify-between gap-24">
                        <a className={wordmark} href="#top">
                            Philae<span className="text-red">Pay</span>
                        </a>
                        <nav className="flex items-center gap-28 max-[640px]:gap-16">
                            <a className={`${navLink} max-[640px]:hidden`} href="#how">
                                How it works
                            </a>
                            <a className={`${navLink} max-[640px]:hidden`} href="#agent">
                                Agent
                            </a>
                            <a className={navLink} href="#merchants">
                                Merchants
                            </a>
                            <Link className={btnPrimarySm} href="/app">
                                Open the app
                            </Link>
                        </nav>
                    </div>
                </div>
            </header>

            <div className={wrap} id="top">
                <section className="grid grid-cols-[minmax(0,1fr)_390px] items-center gap-72 pt-[88px] pb-[112px] max-[980px]:grid-cols-[minmax(0,1fr)] max-[980px]:gap-48 max-[980px]:pt-[56px] max-[980px]:pb-[72px]">
                    <div className="stg flex flex-col gap-24">
                        <div className={eyebrow}>
                            <span className="text-red">Aevum testnet</span> · tUSD8 · Post-quantum receipts
                        </div>
                        <h1 className="text-[64px] font-[300] leading-[68px] tracking-[-.6px] max-[640px]:text-[40px] max-[640px]:leading-[44px] max-[640px]:tracking-[-.4px]">
                            Stablecoin payments you and your AI agent can actually read.
                        </h1>
                        <p className={lead}>
                            Every payment comes with a receipt signed by the merchant. Every month you get a statement. An agent pays your bills within the limits you
                            set, and asks you before it stops anything.
                        </p>
                        <div className="flex flex-wrap gap-12">
                            <Link className={btnPrimary} href="/app">
                                Open the app
                            </Link>
                            <a className={btnGhost} href="#merchants">
                                Apply as a merchant
                            </a>
                        </div>
                        <div className={small}>Non-custodial. Your key is created in your browser and never leaves it.</div>
                    </div>
                    <div className="flex justify-center max-[980px]:hidden">
                        <div className="h-[844px] w-[390px] overflow-hidden rounded-[44px] bg-canvas shadow-[0_0_0_8px_#000,0_0_0_9px_var(--pp-hairline)]">
                            <PhoneWelcome />
                        </div>
                    </div>
                </section>
            </div>

            <section className="border-t border-hairline pt-[96px] pb-112 max-[640px]:pb-72">
                <div className={`${wrap} flex flex-col gap-48`}>
                    <div className={heading}>
                        <div className={eyebrow}>The problem</div>
                        <h2 className={h2}>A wallet tells you a hash moved. It never tells you what you bought.</h2>
                    </div>
                    <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] items-start gap-56 max-[980px]:grid-cols-[minmax(0,1fr)] max-[980px]:gap-40">
                        <div className="rounded-card bg-sheet p-24 shadow-[inset_0_0_0_1px_var(--pp-hairline)] max-[640px]:p-18">
                            <div className={eyebrow}>What a wallet shows</div>
                            <div className="mt-12">
                                <div className={listRow}>
                                    <span className="font-mono text-[13px] text-soft">0x3f9a…c21e</span>
                                    <span>−40.00 USDC</span>
                                </div>
                                <div className={listRow}>
                                    <span className="font-mono text-[13px] text-soft">0x77d0…19ab</span>
                                    <span>−20.00 USDC</span>
                                </div>
                                <div className="flex items-center justify-between gap-12 py-12 text-[15px]">
                                    <span className="font-mono text-[13px] text-soft">0x8f3a…21c9</span>
                                    <span>−50.00 USDC</span>
                                </div>
                            </div>
                            <p className={`${small} mt-14`}>
                                No item, no merchant name, no category. No way to prove it at tax time, and nothing an agent can reason about.
                            </p>
                        </div>
                        <div className={`${card} shadow-[inset_3px_0_0_var(--pp-green)]`}>
                            <div className={eyebrow}>What PhilaePay shows</div>
                            <div className="mt-12">
                                <div className={listRow}>
                                    <div>
                                        <div className="font-[600]">Harvest Market</div>
                                        <div className={small}>Groceries · 3 items</div>
                                    </div>
                                    <div className="flex flex-col items-end gap-4">
                                        <span>−0.040</span>
                                        <span className={tagOk}>Verified</span>
                                    </div>
                                </div>
                                <div className={listRow}>
                                    <div>
                                        <div className="font-[600]">CloudBox</div>
                                        <div className={small}>Subscription · paid by agent</div>
                                    </div>
                                    <div className="flex flex-col items-end gap-4">
                                        <span>−0.020</span>
                                        <span className={tagOk}>Verified</span>
                                    </div>
                                </div>
                                <div className="flex items-center justify-between gap-12 py-12 text-[15px]">
                                    <div>
                                        <div className="font-mono text-[13px]">0x8f3a…21c9</div>
                                        <div className={small}>Transfer outside PhilaePay</div>
                                    </div>
                                    <div className="flex flex-col items-end gap-4">
                                        <span>−0.050</span>
                                        <span className={tagNo}>No receipt</span>
                                    </div>
                                </div>
                            </div>
                            <p className={`${small} mt-14`}>
                                Receipts are signed with ML-DSA-65 and bound to the transfer on Aevum. You can still pay anyone; unsigned transfers are simply marked.
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            <section className={section} id="how">
                <div className={`${wrap} flex flex-col gap-56`}>
                    <div className={heading}>
                        <div className={eyebrow}>How it works</div>
                        <h2 className={h2}>Pay, get a signed receipt, read it like a bank statement.</h2>
                    </div>
                    <div className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-16 max-[980px]:grid-cols-[minmax(0,1fr)]">
                        <div className="flex flex-col gap-14 border-t-2 border-hairline pt-20">
                            <span className="font-mono text-[12px] text-red">01</span>
                            <h3 className={h3}>You pay in tUSD8</h3>
                            <p className={body}>Sign once on your phone. A relayer submits the transfer to Aevum, so you never need gas.</p>
                        </div>
                        <div className="flex flex-col gap-14 border-t-2 border-hairline pt-20">
                            <span className="font-mono text-[12px] text-red">02</span>
                            <h3 className={h3}>The merchant signs a receipt</h3>
                            <p className={body}>
                                Items, amount and category are hashed into a digest the contract records with the transfer. The merchant signs that digest with a
                                post-quantum key.
                            </p>
                        </div>
                        <div className="flex flex-col gap-14 border-t-2 border-hairline pt-20">
                            <span className="font-mono text-[12px] text-red">03</span>
                            <h3 className={h3}>You and your agent read it</h3>
                            <p className={body}>
                                Receipts become your monthly statement, your bill list, and the evidence your agent uses before it suggests anything.
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            <section className={section} id="agent">
                <div
                    className={`${wrap} grid grid-cols-[repeat(2,minmax(0,1fr))] items-center gap-56 max-[980px]:grid-cols-[minmax(0,1fr)] max-[980px]:gap-40`}
                >
                    <div className="flex flex-col gap-20">
                        <div className={eyebrow}>The agent</div>
                        <h2 className={h2}>It pays your bills. It asks before it stops one.</h2>
                        <p className={bodyLg}>
                            The agent watches your receipts and usage. When something looks wrong, it asks a question instead of acting. When you say yes, it pays with
                            a session key that can only spend inside your limits.
                        </p>
                        <div className={`${card} flex flex-col gap-10`}>
                            <div className={agentRow}>
                                <span className="text-muted">Per payment</span>
                                <span>0.06</span>
                            </div>
                            <div className={agentRow}>
                                <span className="text-muted">Per day</span>
                                <span>0.10</span>
                            </div>
                            <div className={agentRow}>
                                <span className="text-muted">Total until 31 Dec</span>
                                <span>0.085 of 0.30</span>
                            </div>
                            <div className="mt-4 h-4 rounded-pill bg-canvas">
                                <div className="bar h-full w-[28%] rounded-pill bg-red" />
                            </div>
                            <div className={small}>Only bills and subscriptions, only merchants you allowed. Revoke on-chain in one tap, no gas.</div>
                        </div>
                    </div>
                    <AgentDemo />
                </div>
            </section>

            <section className={section} id="merchants">
                <div
                    className={`${wrap} grid grid-cols-[repeat(2,minmax(0,1fr))] items-start gap-56 max-[980px]:grid-cols-[minmax(0,1fr)] max-[980px]:gap-40`}
                >
                    <div className="flex flex-col gap-20">
                        <div className={eyebrow}>For merchants</div>
                        <h2 className={h2}>Give your customers receipts their wallet can read.</h2>
                        <p className={bodyLg}>Apply once. We review your business and register your signing key on Aevum for you. You pay no gas and send no transaction.</p>
                        <div className="flex flex-col">
                            <div className={merchantRow}>
                                <span className="pt-[3px] font-mono text-[12px] text-red">01</span>
                                <div className="flex-1">
                                    <div className="font-[600]">Apply</div>
                                    <div className={small}>Business details, payout address and category.</div>
                                </div>
                            </div>
                            <div className={merchantRow}>
                                <span className="pt-[3px] font-mono text-[12px] text-red">02</span>
                                <div className="flex-1">
                                    <div className="font-[600]">Get your signing key</div>
                                    <div className={small}>
                                        Bring an ML-DSA-65 public key, or we send a signing kit that creates one on your server. We never hold your private key.
                                    </div>
                                </div>
                            </div>
                            <div className={merchantRow}>
                                <span className="pt-[3px] font-mono text-[12px] text-red">03</span>
                                <div className="flex-1">
                                    <div className="font-[600]">We register you</div>
                                    <div className={small}>Your payout and key go on the MerchantRegistry. You get a merchant ID.</div>
                                </div>
                            </div>
                            <div className="flex items-start justify-between gap-12 py-12 text-[15px]">
                                <span className="pt-[3px] font-mono text-[12px] text-red">04</span>
                                <div className="flex-1">
                                    <div className="font-[600]">Sign receipts</div>
                                    <div className={small}>Your server signs each receipt digest at checkout. Customers see Verified.</div>
                                </div>
                            </div>
                        </div>
                        <div className={small}>
                            Customers can pay you without this. Registration only adds verified receipts and lets agents pay your subscriptions.
                        </div>
                    </div>
                    <MerchantForm />
                </div>
            </section>

            <section className={section} id="faq">
                <div className={wrap}>
                    <div className="flex max-w-[860px] flex-col gap-32">
                        <div className={eyebrow}>Questions</div>
                        <Faq />
                    </div>
                </div>
            </section>

            <footer className="border-t border-hairline pt-40 pb-56">
                <div className={`${wrap} flex flex-wrap items-center justify-between gap-24`}>
                    <a className={wordmark} href="#top">
                        Philae<span className="text-red">Pay</span>
                    </a>
                    <div className={small}>Built for QDay Aevum Builder Challenge #1. Testnet only: tUSD8 has no value.</div>
                </div>
            </footer>
        </div>
    );
}
