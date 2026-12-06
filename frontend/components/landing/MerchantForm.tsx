'use client';

import { useState } from 'react';
import { btnGhost, btnPrimary, eyebrow, small, tagNo } from './ui';

type Mode = 'kit' | 'have';

type Form = {
    name: string;
    site: string;
    email: string;
    payout: string;
    cat: string;
    sell: string;
    keyMode: Mode;
    key: string;
    ack: boolean;
};

const empty: Form = { name: '', site: '', email: '', payout: '', cat: 'subscription', sell: '', keyMode: 'kit', key: '', ack: false };

const cats: [string, string][] = [
    ['subscription', 'Subscription'],
    ['utility', 'Utility'],
    ['groceries', 'Groceries'],
    ['other', 'Other'],
];

const keys: [Mode, string][] = [
    ['kit', 'Send me the signing kit'],
    ['have', 'I have a public key'],
];

const label = 'flex flex-col gap-6 text-[12px] tracking-[.32px] text-muted';

const chip = (active: boolean) =>
    `min-h-44 cursor-pointer rounded-button border-0 px-16 text-[15px] font-[400] transition active:scale-[.96] ${
        active ? 'bg-white text-canvas' : 'bg-canvas text-ink shadow-[inset_0_0_0_1px_var(--pp-outline)]'
    }`;

const box = (invalid: boolean) =>
    `w-full rounded-input border-0 bg-surface px-14 text-[16px] font-[400] text-ink outline-0 transition-shadow focus:shadow-[inset_0_0_0_2px_var(--pp-red)] ${
        invalid ? 'shadow-[inset_0_0_0_2px_var(--pp-red)]' : 'shadow-[inset_0_-1px_0_var(--pp-outline)]'
    }`;

const input = (invalid: boolean) => `${box(invalid)} h-48`;

const textarea = (invalid: boolean) => `${box(invalid)} min-h-96 resize-y py-12 leading-[1.5]`;

const step = 'flex items-center justify-between gap-12 py-12 text-[15px]';

const stepLine = `${step} border-b border-[#444]`;

export function MerchantForm() {
    const [form, setForm] = useState<Form>(empty);
    const [tried, setTried] = useState(false);
    const [sent, setSent] = useState(false);
    const [ref, setRef] = useState('');

    const patch = (next: Partial<Form>) => setForm((prev) => ({ ...prev, ...next }));

    const okName = form.name.trim().length > 1;
    const okSite = form.site.trim().length > 3;
    const okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim());
    const okPayout = /^0x[0-9a-fA-F]{40}$/.test(form.payout.trim());
    const okKey = form.keyMode === 'kit' || /^0x[0-9a-fA-F]{64,}$/.test(form.key.trim());
    const valid = okName && okSite && okEmail && okPayout && okKey && form.ack;
    const bad = (ok: boolean) => tried && !ok;
    const showPayoutErr = tried && form.payout.trim().length > 0 && !okPayout;
    const showErr = tried && !valid;
    const errText =
        !form.ack && okName && okSite && okEmail && okPayout && okKey
            ? 'Please confirm you understand this is the testnet.'
            : 'Check the fields marked in red.';

    const submit = () => {
        if (!valid) {
            setTried(true);
            return;
        }
        setRef(`PP-M-${Math.floor(1000 + Math.random() * 9000)}`);
        setSent(true);
        setTried(false);
    };

    const reset = () => {
        setForm(empty);
        setTried(false);
        setSent(false);
        setRef('');
    };

    if (sent) {
        return (
            <div className="rounded-card bg-surface p-28">
                <div className="scr flex flex-col gap-18">
                    <div className="pop flex h-56 w-56 items-center justify-center rounded-pill bg-green">
                        <svg fill="none" height="26" stroke="#fff" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" viewBox="0 0 24 24" width="26">
                            <path d="M5 12.5l4.5 4.5L19 7.5" />
                        </svg>
                    </div>
                    <div className={eyebrow}>Application received</div>
                    <h3 className="text-[30px] font-[300] leading-[36px] tracking-[-.3px]">Thanks, {form.name}.</h3>
                    <div className="flex items-center gap-10">
                        <span className={small}>Reference</span>
                        <span className="rounded-button bg-canvas px-10 py-6 font-mono text-[12px]">{ref}</span>
                    </div>
                    <div className="flex flex-col">
                        <div className={stepLine}>
                            <span>Review</span>
                            <span className={small}>Within 2 working days</span>
                        </div>
                        <div className={stepLine}>
                            <span>{form.keyMode === 'kit' ? 'Signing kit' : 'Key check'}</span>
                            <span className={small}>{form.keyMode === 'kit' ? 'Creates your key on your server' : 'We verify the key format'}</span>
                        </div>
                        <div className={step}>
                            <span>Register on Aevum</span>
                            <span className={small}>We pay the gas</span>
                        </div>
                    </div>
                    <div className={small}>
                        We will write to <span className="text-ink">{form.email}</span> with your merchant ID and the signing SDK.
                    </div>
                    <button className={btnGhost} onClick={reset} type="button">
                        Send another application
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="rounded-card bg-surface p-28">
            <div className="flex flex-col gap-18">
                <div className="flex items-center justify-between gap-12">
                    <div className={eyebrow}>Merchant application</div>
                    <span className={tagNo}>Testnet</span>
                </div>

                <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-12 max-[640px]:grid-cols-[minmax(0,1fr)]">
                    <label className={label}>
                        Business name
                        <input className={input(bad(okName))} onChange={(event) => patch({ name: event.target.value })} placeholder="CloudBox" value={form.name} />
                    </label>
                    <label className={label}>
                        Website or store link
                        <input
                            className={input(bad(okSite))}
                            onChange={(event) => patch({ site: event.target.value })}
                            placeholder="cloudbox.example"
                            value={form.site}
                        />
                    </label>
                </div>

                <label className={label}>
                    Contact email
                    <input
                        className={input(bad(okEmail))}
                        onChange={(event) => patch({ email: event.target.value })}
                        placeholder="billing@cloudbox.example"
                        type="email"
                        value={form.email}
                    />
                </label>

                <label className={label}>
                    Payout address on Aevum
                    <input
                        className={`${input(bad(okPayout))} font-mono text-[14px]`}
                        onChange={(event) => patch({ payout: event.target.value })}
                        placeholder="0x…"
                        value={form.payout}
                    />
                </label>
                {showPayoutErr ? <div className="-mt-10 text-[13px] tracking-[0] text-red-text">Use a 0x address with 40 hex characters.</div> : null}

                <div className="flex flex-col gap-8">
                    <div className="text-[12px] tracking-[.32px] text-muted">Category</div>
                    <div className="flex flex-wrap gap-8">
                        {cats.map(([id, text]) => (
                            <button className={chip(form.cat === id)} key={id} onClick={() => patch({ cat: id })} type="button">
                                {text}
                            </button>
                        ))}
                    </div>
                </div>

                <label className={label}>
                    What you sell
                    <textarea
                        className={textarea(false)}
                        onChange={(event) => patch({ sell: event.target.value })}
                        placeholder="Cloud storage, monthly plan 0.02 tUSD8"
                        value={form.sell}
                    />
                </label>

                <div className="flex flex-col gap-8">
                    <div className="text-[12px] tracking-[.32px] text-muted">Signing key</div>
                    <div className="flex flex-wrap gap-8">
                        {keys.map(([id, text]) => (
                            <button className={chip(form.keyMode === id)} key={id} onClick={() => patch({ keyMode: id })} type="button">
                                {text}
                            </button>
                        ))}
                    </div>
                </div>

                {form.keyMode === 'have' ? (
                    <label className={label}>
                        ML-DSA-65 public key (hex, 1,952 bytes)
                        <textarea
                            className={`${textarea(bad(okKey))} font-mono text-[13px]`}
                            onChange={(event) => patch({ key: event.target.value })}
                            placeholder="0x…"
                            value={form.key}
                        />
                    </label>
                ) : null}

                <label className="flex cursor-pointer items-start gap-10 text-[14px] leading-[1.45] text-soft">
                    <input checked={form.ack} className="mt-[3px] mr-[3px] mb-[3px] ml-4 accent-red" onChange={(event) => patch({ ack: event.target.checked })} type="checkbox" />
                    I understand PhilaePay runs on the Aevum testnet and payments use test tUSD8.
                </label>

                {showErr ? <div className="text-[13px] tracking-[0] text-red-text">{errText}</div> : null}

                <button className={`${btnPrimary} w-full`} onClick={submit} type="button">
                    Send application
                </button>

                <div className={small}>We reply within two working days. Registration is free.</div>
            </div>
        </div>
    );
}
