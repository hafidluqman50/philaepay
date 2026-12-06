const Switch = ({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) => (
    <button
        aria-label={label}
        aria-pressed={checked}
        className={`flex h-[26px] w-[44px] items-center rounded-pill p-[3px] transition-colors duration-[250ms] ${checked ? 'bg-green' : 'bg-surface'}`}
        onClick={onChange}
        type="button"
    >
        <span
            className={`h-[20px] w-[20px] rounded-pill bg-white transition-transform duration-[250ms] ease-[cubic-bezier(.65,0,.35,1)] ${checked ? 'translate-x-[18px]' : ''}`}
        />
    </button>
);

export { Switch };
