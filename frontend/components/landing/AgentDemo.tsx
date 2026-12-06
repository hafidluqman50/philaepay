'use client';

import { useState } from 'react';
import { btnGhost, btnWhite, card, small } from './ui';

const agentEyebrow = 'text-[12px] font-[600] uppercase tracking-[.6px] text-red-text';

const question = 'mt-10 text-[22px] font-[300] leading-[1.3]';

export function AgentDemo() {
    const [message, setMessage] = useState('');

    return (
        <div className="flex flex-col gap-12">
            <div className={`${card} shadow-[inset_3px_0_0_var(--pp-red)]`}>
                <div className={agentEyebrow}>From your agent</div>
                <div className={question}>CloudBox renews in 2 days. You haven&apos;t opened it since 9 Nov. Stop it?</div>
                <div className={`${small} mt-6`}>Based on a usage record signed by CloudBox.</div>
                <div className="mt-16 grid grid-cols-2 gap-8">
                    <button className={btnWhite} onClick={() => setMessage('Stopped. No transaction sent; CloudBox will not renew.')} type="button">
                        Stop it
                    </button>
                    <button className={btnGhost} onClick={() => setMessage('Kept. I will ask again next month.')} type="button">
                        Keep
                    </button>
                </div>
                {message ? <div className={`${small} pop mt-12 text-ink`}>{message}</div> : null}
            </div>

            <div className={`${card} shadow-[inset_3px_0_0_var(--pp-red)]`}>
                <div className={agentEyebrow}>From your agent</div>
                <div className={question}>News+ raised its price from 0.010 to 0.015. Keep paying it?</div>
                <div className={`${small} mt-6`}>Compared across two signed receipts.</div>
            </div>
        </div>
    );
}
