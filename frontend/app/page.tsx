import type { Metadata } from 'next';
import Link from 'next/link';
import { AgentDemo } from '@/components/landing/AgentDemo';
import { Faq } from '@/components/landing/Faq';
import { MerchantForm } from '@/components/landing/MerchantForm';
import { Logo } from '@/components/brand/Logo';
import { MetalArt } from '@/components/card/MetalArt';
import { Lattice } from '@/components/landing/motion/Lattice';
import { PhoneStory } from '@/components/landing/motion/PhoneStory';
import type { Step } from '@/components/landing/motion/PhoneStory';
import { Reveal } from '@/components/landing/motion/Reveal';
import { Threat } from '@/components/landing/motion/Threat';
import { Typed } from '@/components/landing/motion/Typed';
import {
    bodyLg,
    btnGhost,
    btnPrimary,
    btnPrimarySm,
    card,
    eyebrow,
    h2,
    lead,
    navLink,
    section,
    small,
    tagNo,
    tagOk,
    wrap,
} from '@/components/landing/ui';

export const metadata: Metadata = {
    title: 'PhilaePay landing page',
    description: 'Stablecoin payments you and your AI agent can actually read.',
};

const heading = 'flex max-w-[760px] flex-col gap-14';

const listRow = 'flex items-center justify-between gap-12 border-b border-[#444] py-12 text-[15px]';

const merchantRow = 'flex items-start justify-between gap-12 border-b border-hairline py-12 text-[15px]';

const agentRow = 'flex justify-between text-[15px]';

const EXPLORER = 'https://explorer-test.qday.info/tx/';

const HEADLINE = 'Stablecoin payments you and your AI agent can actually read.';

// Real screens from the running app on Aevum testnet, 2026-12-10.
const STEPS: Step[] = [
    {
        image: '/landing/home.webp',
        alt: 'PhilaePay home with a balance of 1.00 tUSD8',
        title: 'An account, not a hash',
        body: 'Your balance in tUSD8 on Aevum, your account card and every payment in plain words.',
        focus: [42, 163, 300, 186],
        zoom: 1.2,
    },
    {
        image: '/landing/confirm.webp',
        alt: 'Confirm payment sheet with a network fee of 0',
        title: 'No gas to hold',
        body: 'You confirm the amount. The relayer pays the network fee, so the fee you see is 0.',
        focus: [42, 705, 346, 60],
        zoom: 1.3,
    },
    {
        image: '/landing/signing.webp',
        alt: 'Signing with your ML-DSA key',
        title: 'Signed with your ML-DSA key',
        body: 'The signature is made on your device with ML-DSA-65. Your key never leaves it.',
        focus: [42, 680, 346, 160],
        zoom: 1.25,
    },
    {
        image: '/landing/confirmed.webp',
        alt: 'Payment confirmed on Aevum with its transaction hash',
        title: 'Checked on Aevum',
        body: 'Your account checks the ML-DSA signature on-chain, then the tUSD8 moves. The hash links straight to the explorer.',
        focus: [42, 640, 346, 170],
        zoom: 1.25,
    },
];

const PROOF: [string, string, string][] = [
    ['Payment from the app', 'execute on PhilaeAccount · 0.05 tUSD8', '0x55db1b87ff7b5b6a0d6e63c38668d6332a95ae8f4848f540c3f26591f2d52605'],
    ['Agent budget', 'SessionSet · 0.1 per payment, 0.2 per day, 0.3 total', '0x74649b461d3bb3e8a44ce256b10add55c01f6d97f5dfd2ba428bb308eda0dfab'],
    ['Agent payment', "ReceiptPaid · signed by the agent's own ML-DSA key", '0x18c0e861c6f172fa2fb2eff87ca49849f953b37475e31813dfaa11d11058c74d'],
    ['Limit held', 'Reverted · MerchantCategoryNotAllowed', '0xe8c887c39921c592d90d13104a55fb13e990e0a57486e95eb0b7921fc0bf0422'],
];

const short = (hash: string) => `${hash.slice(0, 10)}…${hash.slice(-6)}`;

export default function Landing() {
    return (
        <div className="min-h-screen bg-canvas font-sans leading-[normal] text-ink tracking-[.16px] subpixel-antialiased">
            <header className="sticky top-0 z-[5] border-b border-hairline bg-[rgba(24,24,24,.92)] backdrop-blur-[8px]">
                <div className={wrap}>
                    <div className="flex h-64 items-center justify-between gap-24">
                        <a aria-label="PhilaePay home" href="#top">
                            <Logo animate size={30} />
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

            <div className="relative overflow-hidden" id="top">
                <div className="pointer-events-none absolute inset-0 pp-grain opacity-40" />
                <div className={wrap}>
                    <section className="relative grid grid-cols-[minmax(0,1fr)_480px] items-center gap-48 pt-[88px] pb-[112px] max-[980px]:grid-cols-[minmax(0,1fr)] max-[980px]:pt-[56px] max-[980px]:pb-[72px]">
                        <div className="stg flex flex-col gap-24">
                            <div className={eyebrow}>
                                <span className="text-red">Aevum testnet</span> · tUSD8 · Post-quantum account
                            </div>
                            <h1 aria-label={HEADLINE} className="pp-rise text-[64px] font-[300] leading-[68px] tracking-[-.6px] max-[640px]:text-[40px] max-[640px]:leading-[44px] max-[640px]:tracking-[-.4px]">
                                {HEADLINE.split(' ').map((word, index) => (
                                    <span aria-hidden="true" key={`${word}-${index}`}>
                                        <span style={{ animationDelay: `${0.1 + index * 0.05}s` }}>{word}&nbsp;</span>
                                    </span>
                                ))}
                            </h1>
                            <p className={lead}>
                                Every payment is signed with your ML-DSA-65 key and checked on Aevum. Payments to a registered shop carry their receipt on-chain. Every
                                month you get a statement. An agent pays your bills within the limits you set.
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
                        <div className="relative flex h-[480px] items-center justify-center max-[980px]:h-[360px]">
                            <Lattice className="absolute inset-0 h-full w-full" />
                            <div className="pp-reveal pp-in relative w-[420px] max-w-full rotate-[-6deg] transition-transform duration-700 hover:rotate-0 max-[640px]:w-[300px]">
                                <div className="relative aspect-[1.586] overflow-hidden rounded-bigcard">
                                    <MetalArt address="0xeB42D6C2407F7E6437cc2d774a37c623fCEC92a6" variant="front" />
                                </div>
                            </div>
                        </div>
                    </section>
                </div>
            </div>

            <section className="border-t border-hairline pt-[96px] pb-112 max-[640px]:pb-72" id="threat">
                <div className={`${wrap} flex flex-col gap-40`}>
                    <Reveal className={heading}>
                        <div className={eyebrow}>The threat</div>
                        <h2 className={h2}>
                            <Typed text="Every crypto wallet signs with ECDSA." />
                        </h2>
                        <p className={bodyLg}>
                            Its public key sits on-chain for anyone to read. A large enough quantum computer running Shor&apos;s algorithm could derive the private key
                            from it.
                        </p>
                    </Reveal>
                    <Threat />
                </div>
            </section>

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
                                        <span className={tagOk}>Receipt</span>
                                    </div>
                                </div>
                                <div className={listRow}>
                                    <div>
                                        <div className="font-[600]">CloudBox</div>
                                        <div className={small}>Subscription · paid by agent</div>
                                    </div>
                                    <div className="flex flex-col items-end gap-4">
                                        <span>−0.020</span>
                                        <span className={tagOk}>Receipt</span>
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
                                Payments through a registered shop record a receipt digest with the transfer on Aevum. You can still pay anyone; those transfers are simply marked.
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            <section className={`${section} overflow-clip`} id="how">
                <div className={`${wrap} flex flex-col gap-24`}>
                    <Reveal className={heading}>
                        <div className={eyebrow}>How it works</div>
                        <h2 className={h2}>Sign on your phone. Aevum checks it. Read it like a bank statement.</h2>
                    </Reveal>
                    <PhoneStory steps={STEPS} />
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
                            The agent reads your receipts and bills. When something looks wrong, it asks a question instead of acting. When you say yes, it pays with
                            a session key that can only spend inside your limits.
                        </p>
                        <div className={`${card} flex flex-col gap-10`}>
                            <div className={agentRow}>
                                <span className="text-muted">Per payment</span>
                                <span>0.10</span>
                            </div>
                            <div className={agentRow}>
                                <span className="text-muted">Per day</span>
                                <span>0.20</span>
                            </div>
                            <div className={agentRow}>
                                <span className="text-muted">In total</span>
                                <span>0.30</span>
                            </div>
                            <div className="mt-4 h-4 rounded-pill bg-canvas">
                                <div className="bar h-full w-[28%] rounded-pill bg-red" />
                            </div>
                            <div className={small}>Only the merchants you allowed, until the date you set. You sign the session; the relayer only pays the gas.</div>
                        </div>
                    </div>
                    <AgentDemo />
                </div>
            </section>

            <section className={section} id="proof">
                <div className={`${wrap} flex flex-col gap-32`}>
                    <Reveal className={heading}>
                        <div className={eyebrow}>On-chain, not on a slide</div>
                        <h2 className={h2}>Every claim above is a transaction you can open.</h2>
                    </Reveal>
                    <div className="flex flex-col">
                        {PROOF.map(([label, detail, hash], index) => (
                            <Reveal delay={index * 0.08} key={hash}>
                                <a
                                    className="grid grid-cols-[220px_minmax(0,1fr)_auto] items-center gap-24 border-b border-hairline py-18 text-[15px] text-ink no-underline transition hover:bg-surface max-[980px]:grid-cols-[minmax(0,1fr)] max-[980px]:gap-6"
                                    href={`${EXPLORER}${hash}`}
                                    rel="noreferrer"
                                    target="_blank"
                                >
                                    <span className="font-[600]">{label}</span>
                                    <span className="text-soft">{detail}</span>
                                    <span className="font-mono text-[13px] text-red-text">{short(hash)} ↗</span>
                                </a>
                            </Reveal>
                        ))}
                    </div>
                    <div className={small}>Aevum testnet · chain 44005 · explorer-test.qday.info</div>
                </div>
            </section>

            <section className={section} id="merchants">
                <div
                    className={`${wrap} grid grid-cols-[repeat(2,minmax(0,1fr))] items-start gap-56 max-[980px]:grid-cols-[minmax(0,1fr)] max-[980px]:gap-40`}
                >
                    <div className="flex flex-col gap-20">
                        <div className={eyebrow}>For merchants</div>
                        <h2 className={h2}>Give your customers receipts their wallet can read.</h2>
                        <p className={bodyLg}>Apply once. We review your business and register you on the MerchantRegistry on Aevum. You pay no gas and send no transaction.</p>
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
                                    <div className="font-[600]">Pick your category</div>
                                    <div className={small}>The category decides which agent sessions may pay you, for example bills and subscriptions.</div>
                                </div>
                            </div>
                            <div className={merchantRow}>
                                <span className="pt-[3px] font-mono text-[12px] text-red">03</span>
                                <div className="flex-1">
                                    <div className="font-[600]">We register you</div>
                                    <div className={small}>Your payout address and category go on the MerchantRegistry. You get a merchant ID.</div>
                                </div>
                            </div>
                            <div className="flex items-start justify-between gap-12 py-12 text-[15px]">
                                <span className="pt-[3px] font-mono text-[12px] text-red">04</span>
                                <div className="flex-1">
                                    <div className="font-[600]">Get paid with receipts</div>
                                    <div className={small}>Each payment to you records its receipt digest on-chain in the ReceiptPaid event.</div>
                                </div>
                            </div>
                        </div>
                        <div className={small}>
                            Customers can pay you without this. Registration adds on-chain receipts and lets agents pay your subscriptions.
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
                    <a aria-label="PhilaePay home" href="#top">
                        <Logo size={28} />
                    </a>
                    <div className={small}>Built for QDay Aevum Builder Challenge #1. Testnet only: tUSD8 has no value.</div>
                </div>
            </footer>
        </div>
    );
}
