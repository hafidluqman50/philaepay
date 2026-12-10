'use client';

import { useState } from 'react';

const faqs: [string, string][] = [
    [
        'Is PhilaePay custodial?',
        'No. Your 24-word recovery phrase is made in your browser and derives your ML-DSA-65 key. The key is encrypted with your device password and stays on your device. We keep your public address, nothing else.',
    ],
    [
        'Can I pay someone who is not a registered merchant?',
        'Yes. Any address can receive tUSD8. The payment simply shows "No receipt", because it does not go through a registered shop.',
    ],
    [
        'What does post-quantum mean here?',
        'Your account is a smart account owned by an ML-DSA-65 key, the NIST-standardised signature scheme (FIPS 204) designed to resist quantum computers. Aevum checks that signature on-chain before any money moves. No ECDSA key can move your funds.',
    ],
    [
        'What can the agent do with my money?',
        'Only pay bills and subscriptions you allowed, from merchants you allowed, under per-payment, daily and total caps, until an expiry date. It cannot withdraw or send to other addresses. You can revoke it on-chain in one tap.',
    ],
    [
        'Why do merchants apply instead of signing up instantly?',
        'During the testnet we review each merchant so the names you see on receipts are real businesses. We register the merchant on Aevum for them, so they never need gas.',
    ],
];

export function Faq() {
    const [open, setOpen] = useState(0);

    return (
        <div>
            {faqs.map(([question, answer], index) => (
                <div className="border-b border-hairline" key={question}>
                    <button
                        className="flex w-full cursor-pointer items-start justify-between gap-16 border-0 bg-transparent py-22 text-left"
                        onClick={() => setOpen(open === index ? -1 : index)}
                        type="button"
                    >
                        <span className="text-[18px] font-[400] leading-[26px] text-ink">{question}</span>
                        <span className="shrink-0 font-mono text-[18px] font-[400] leading-[26px] text-muted">{open === index ? '−' : '+'}</span>
                    </button>
                    {open === index ? <p className="scr mb-22 max-w-[720px] text-[15px] leading-[24px] text-soft">{answer}</p> : null}
                </div>
            ))}
        </div>
    );
}
