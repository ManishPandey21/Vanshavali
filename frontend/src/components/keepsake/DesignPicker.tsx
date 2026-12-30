import { useId } from "react";
import { useTranslation } from "react-i18next";
import { POSTER_DESIGNS, type PosterDesign } from "../../lib/cards";
import { Field, Select } from "../ui/form";
import branches from "../../assets/keepsake/branches.webp";
import fan from "../../assets/keepsake/fan.webp";
import heirloom from "../../assets/keepsake/heirloom.webp";
import simple from "../../assets/keepsake/simple.webp";

/** Small pictures of the real drawings (lib/posters.ts) with an invented family. */
const PICTURES: Record<PosterDesign, string> = { simple, heirloom, branches, fan };

interface Props {
  value: PosterDesign;
  onChange: (design: PosterDesign) => void;
}

/** The designs of the framed vanshavali, chosen by their picture. */
export function DesignPicker({ value, onChange }: Props) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <fieldset>
      <legend className="text-base font-semibold">{t("keepsake.design")}</legend>
      <div className="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {POSTER_DESIGNS.map((d) => (
          <label
            key={d}
            className={`flex cursor-pointer flex-col gap-2 rounded-lg border-2 bg-white p-2 text-base has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-kumkum-700 ${value === d ? "border-kumkum-700" : "border-stone-200 hover:border-stone-400"}`}
          >
            <span className="flex h-28 items-center justify-center rounded bg-parchment-deep p-1.5 sm:h-32">
              <img src={PICTURES[d]} alt="" loading="lazy" decoding="async" className="max-h-full max-w-full shadow-md" />
            </span>
            <span className="flex items-start gap-2 font-semibold">
              <input type="radio" name={id} className="mt-0.5 size-5 shrink-0 accent-kumkum-700" checked={value === d} onChange={() => onChange(d)} aria-describedby={`${id}-${d}`} />
              {t(`keepsake.designs.${d}.name`)}
            </span>
            <span id={`${id}-${d}`} className="text-sm text-ink-muted">
              {t(`keepsake.designs.${d}.about`)}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The same choice beside the finished picture, so that designs can be compared with the family's own names. */
export function DesignSelect({ value, onChange }: Props) {
  const { t } = useTranslation();
  return (
    <Field label={t("keepsake.design")}>
      {(p) => (
        <Select {...p} value={value} onChange={(e) => onChange(e.target.value as PosterDesign)}>
          {POSTER_DESIGNS.map((d) => (
            <option key={d} value={d}>
              {t(`keepsake.designs.${d}.name`)}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}
