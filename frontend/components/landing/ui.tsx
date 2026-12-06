const wrap = 'mx-auto w-full max-w-[1200px] px-64 max-[640px]:px-16';

const btnBase = 'inline-flex min-h-48 items-center justify-center gap-8 rounded-button border-0 px-16 text-center text-[14px] font-[600] tracking-[.4px] no-underline transition active:scale-[.97]';

const btnPrimary = `${btnBase} bg-red text-white hover:bg-red-hover hover:text-white`;

const btnPrimarySm = `${btnBase} min-h-40 bg-red text-white hover:bg-red-hover hover:text-white`;

const btnGhost = `${btnBase} bg-transparent text-ink shadow-[inset_0_0_0_1px_var(--pp-outline)] hover:bg-surface hover:text-ink`;

const btnWhite = `${btnBase} bg-white text-canvas hover:text-canvas`;

const eyebrow = 'text-[12px] font-[600] uppercase tracking-[.6px] text-muted';

const h2 = 'text-[40px] font-[300] leading-[46px] tracking-[-.4px] max-[640px]:text-[30px] max-[640px]:leading-[36px]';

const h3 = 'text-[18px] font-[600] leading-[26px]';

const lead = 'text-[19px] leading-[30px] text-soft max-[640px]:text-[17px] max-[640px]:leading-[27px]';

const body = 'text-[15px] leading-[24px] text-soft';

const bodyLg = 'text-[17px] leading-[27px] text-soft';

const small = 'text-[13px] leading-[20px] text-muted';

const card = 'rounded-card bg-surface p-24 max-[640px]:p-18';

const tagOk = 'rounded-tag bg-green-tag px-8 py-[3px] text-[11px] font-[600] tracking-[.4px] text-green-text';

const tagNo = 'rounded-tag px-8 py-[3px] text-[11px] font-[600] tracking-[.4px] text-muted shadow-[inset_0_0_0_1px_var(--pp-outline)]';

const wordmark = 'text-[20px] font-[600] tracking-[0] text-ink no-underline hover:text-ink';

const section = 'border-t border-hairline pt-112 pb-112 max-[640px]:pt-72 max-[640px]:pb-72';

const navLink = 'text-[14px] text-soft no-underline transition-colors hover:text-ink';

export {
    wrap,
    btnPrimary,
    btnPrimarySm,
    btnGhost,
    btnWhite,
    eyebrow,
    h2,
    h3,
    lead,
    body,
    bodyLg,
    small,
    card,
    tagOk,
    tagNo,
    wordmark,
    section,
    navLink,
};
