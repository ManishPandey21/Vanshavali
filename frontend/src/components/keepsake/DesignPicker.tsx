import { useId } from "react";
import { useTranslation } from "react-i18next";
import { POSTER_DESIGNS, type PosterDesign } from "../../lib/cards";
import { Field, Select } from "../ui/form";
import bookColour from "../../assets/keepsake/book-colour.webp";
import bookGold from "../../assets/keepsake/book-gold.webp";
import bookIvory from "../../assets/keepsake/book-ivory.webp";
import bookSimple from "../../assets/keepsake/book-simple.webp";
import branches from "../../assets/keepsake/branches.webp";
import circle from "../../assets/keepsake/circle.webp";
import classic from "../../assets/keepsake/classic.webp";
import fan from "../../assets/keepsake/fan.webp";
import half from "../../assets/keepsake/half.webp";
import heirloom from "../../assets/keepsake/heirloom.webp";
import simple from "../../assets/keepsake/simple.webp";
import wall from "../../assets/keepsake/wall.webp";
import wide from "../../assets/keepsake/wide.webp";

/** Small pictures of the real drawings and covers with an invented family. */
const DESIGNS: Record<PosterDesign, string> = { simple, classic, heirloom, branches, fan, wall, half, wide, circle };
export type Edition = "simple" | "ivory" | "gold" | "colour";
const EDITIONS: Record<Edition, string> = { ivory: bookIvory, gold: bookGold, colour: bookColour, simple: bookSimple };

interface Choice<T> {
  value: T;
  onChange: (value: T) => void;
}

/** A choice made by its picture. */
function PicturePicker<T extends string>({ legend, pictures, words, columns, value, onChange }: Choice<T> & { legend: string; pictures: Record<T, string>; words: string; columns: string }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <fieldset>
      <legend className="text-base font-semibold">{legend}</legend>
      <div className={`mt-2 grid grid-cols-2 gap-3 ${columns}`}>
        {(Object.keys(pictures) as T[]).map((d) => (
          <label
            key={d}
            className={`flex cursor-pointer flex-col gap-2 rounded-lg border-2 bg-white p-2 text-base has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-kumkum-700 ${value === d ? "border-kumkum-700" : "border-stone-200 hover:border-stone-400"}`}
          >
            <span className="flex h-28 items-center justify-center rounded bg-parchment-deep p-1.5 sm:h-32">
              <img src={pictures[d]} alt="" loading="lazy" decoding="async" className="max-h-full max-w-full shadow-md" />
            </span>
            <span className="flex items-start gap-2 font-semibold">
              <input type="radio" name={id} className="mt-0.5 size-5 shrink-0 accent-kumkum-700" checked={value === d} onChange={() => onChange(d)} aria-describedby={`${id}-${d}`} />
              {t(`${words}.${d}.name`)}
            </span>
            <span id={`${id}-${d}`} className="text-sm text-ink-muted">
              {t(`${words}.${d}.about`)}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The designs of the framed vanshavali. */
export function DesignPicker(p: Choice<PosterDesign>) {
  const { t } = useTranslation();
  return <PicturePicker {...p} legend={t("keepsake.design")} pictures={DESIGNS} words="keepsake.designs" columns="sm:grid-cols-3 xl:grid-cols-5" />;
}

/** The editions of the family book. */
export function EditionPicker(p: Choice<Edition>) {
  const { t } = useTranslation();
  return <PicturePicker {...p} legend={t("keepsake.bookEdition")} pictures={EDITIONS} words="keepsake.editions" columns="sm:grid-cols-4 xl:max-w-4xl" />;
}

/** The same choice beside the finished picture, so that designs can be compared with the family's own names. */
export function DesignSelect({ value, onChange }: Choice<PosterDesign>) {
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
