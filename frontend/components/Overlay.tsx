'use client';

import type React from 'react';
import { createPortal } from 'react-dom';

const Toast = ({ message }: { message: string }) => {
    if (!message) {
        return null;
    }
    return <div className="toast absolute inset-x-16 top-16 z-[5] rounded-card bg-white px-14 py-12 font-[600] text-[14px] leading-[1.17] text-canvas">{message}</div>;
};

const Sheet = ({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) => {
    if (!open || typeof document === 'undefined') {
        return null;
    }
    return createPortal(
        <div className="fixed inset-0 z-40 flex items-end justify-center">
            <button aria-label="Close" className="bd absolute inset-0 bg-black/60" onClick={onClose} type="button" />
            <div className="sheet relative z-50 flex w-full max-w-[390px] flex-col gap-14 rounded-t-bigcard bg-sheet px-22 pb-32 pt-12 leading-[1.17]">
                <div className="mx-auto h-[4px] w-[40px] rounded-pill bg-outline" />
                {children}
            </div>
        </div>,
        document.body,
    );
};

export { Sheet, Toast };
