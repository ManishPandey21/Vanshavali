import { useTranslation } from "react-i18next";

/** An on/off switch with its state in words, 44px high; name and explanation come from the page. */
export function Switch({
  checked,
  onChange,
  disabled,
  labelledBy,
  describedBy,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  labelledBy: string;
  describedBy?: string;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-1 text-base font-semibold disabled:cursor-wait"
    >
      <span aria-hidden>{t(checked ? "digest.on" : "digest.off")}</span>
      <span aria-hidden className={`relative h-8 w-14 rounded-full border-2 ${checked ? "border-kumkum-800 bg-kumkum-700" : "border-stone-500 bg-stone-200"}`}>
        <span className={`absolute top-0.5 size-6 rounded-full transition-all motion-reduce:transition-none ${checked ? "left-6.5 bg-white" : "left-0.5 bg-stone-600"}`} />
      </span>
    </button>
  );
}
