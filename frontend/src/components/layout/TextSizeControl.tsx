import { useId } from "react";
import { useTranslation } from "react-i18next";
import { TEXT_SIZES, setTextSize, useTextSize } from "../../lib/textSize";

const GLYPH = { normal: "text-base", large: "text-xl", largest: "text-2xl" };

/** "Aa Aa Aa": the size of all text, one tap each. */
export function TextSizeControl({ className = "px-3 py-2" }: { className?: string }) {
  const { t } = useTranslation();
  const size = useTextSize();
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className={className}>
      <p id={id} className="mb-1 text-base">
        {t("textSize.label")}
      </p>
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-parchment-deep p-1">
        {TEXT_SIZES.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={size === s}
            aria-label={t(`textSize.${s}`)}
            onClick={() => setTextSize(s)}
            className={`grid min-h-11 place-items-center rounded-md font-display leading-none font-semibold text-ink ${GLYPH[s]} ${size === s ? "bg-white shadow-sm ring-2 ring-kumkum-700" : "hover:bg-white/60"}`}
          >
            <span aria-hidden>Aa</span>
          </button>
        ))}
      </div>
    </div>
  );
}
