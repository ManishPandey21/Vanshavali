import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronRight, Star, Trash2 } from "lucide-react";
import type { EvidenceStatus, NameIn, NameType } from "../../api/types";
import { SCRIPTS, detectScript, isRtl } from "../../lib/names";
import { Field, Select, TextInput } from "../ui/form";
import { SmartSelect } from "../ui/SmartSelect";
import { TransliterationSuggestion } from "./TransliterationSuggestion";

export const NAME_TYPES: NameType[] = ["birth", "married", "alias", "religious", "professional", "nickname", "transliteration", "historical"];
export const EVIDENCE_STATUSES: EvidenceStatus[] = [
  "USER_ASSERTION",
  "FAMILY_RECOLLECTION",
  "SOURCED",
  "CORROBORATED",
  "DISPUTED",
  "SUPERSEDED",
  "DISPROVEN",
];

export type NameDraft = NameIn;

export function emptyName(preferred = false, language = "en", script = "Latn"): NameDraft {
  return { type: "birth", given_name: "", surname: "", language, script, is_preferred: preferred, evidence_status: "USER_ASSERTION" };
}

export function nameHasContent(n: NameDraft): boolean {
  return [n.given_name, n.surname, n.full_name_as_recorded, n.middle_names, n.patronymic, n.family_house_name].some((v) => !!v && v.trim());
}

/** Strip empty strings so the API receives nulls rather than "" for optional parts. */
export function cleanName(n: NameDraft): NameIn {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(n)) {
    if (typeof v === "string") {
      const s = v.trim();
      if (s) out[k] = s;
    } else if (v !== undefined && v !== null) out[k] = v;
  }
  return out as NameIn;
}

/** Typing in an Indic script picks that script, unless one was already chosen. */
function useNameSetters(value: NameDraft, onChange: (n: NameDraft) => void) {
  const set = (patch: Partial<NameDraft>) => onChange({ ...value, ...patch });
  const onText = (patch: Partial<NameDraft>, text: string) => {
    const det = detectScript(text);
    if (det && det.script !== "Latn" && (value.script ?? "Latn") === "Latn") set({ ...patch, script: det.script, language: det.language });
    else set(patch);
  };
  return { set, onText, lang: value.language ?? undefined, dir: isRtl(value.script) ? ("rtl" as const) : undefined };
}

/**
 * One name: given name and surname first, everything else about it under one "More about this name"
 * (audit item 40). In the add-person form the first name leaves its extras to the form's own
 * "More details" (`extras="elsewhere"`), so there is a single place to open.
 */
export function NameFields({
  value,
  onChange,
  onRemove,
  index,
  error,
  onAddName,
  extras = "here",
  plain = false,
  autoFocus = false,
}: {
  value: NameDraft;
  onChange: (n: NameDraft) => void;
  onRemove?: () => void;
  index: number;
  error?: string | null;
  /** When given, offers the name in the other script as a separate name (ADR-0025). */
  onAddName?: (n: NameDraft) => void;
  extras?: "here" | "elsewhere";
  /** the only name: no box and no "Name 1" heading around it */
  plain?: boolean;
  autoFocus?: boolean;
}) {
  const { t } = useTranslation();
  const [more, setMore] = useState(value.type !== "birth" && value.type !== undefined);
  // The "a name needs a given name or surname" error belongs to both inputs (WCAG 3.3.1 / 1.3.1).
  const errId = useId();
  const withNameError = (p: { "aria-describedby"?: string; "aria-invalid"?: boolean }) =>
    error ? { "aria-invalid": true, "aria-describedby": [p["aria-describedby"], errId].filter(Boolean).join(" ") } : {};
  const { set, onText, lang, dir } = useNameSetters(value, onChange);

  return (
    <div className={plain ? "" : "rounded-lg border border-stone-300 bg-parchment/50 p-3"} role="group" aria-label={t("names.recordN", { n: index + 1 })}>
      {!plain && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-base font-semibold">
            {t("names.recordN", { n: index + 1 })}
            {value.is_preferred && (
              <span className="ml-2 inline-flex items-center gap-1 text-sm font-medium text-haldi-700">
                <Star className="size-3.5 fill-current" aria-hidden /> {t("names.preferred")}
              </span>
            )}
          </p>
          <div className="flex items-center gap-2">
            {!value.is_preferred && (
              <button type="button" className="min-h-11 px-1 text-sm font-medium text-kumkum-800 underline" onClick={() => set({ is_preferred: true })}>
                {t("names.makePreferred")}
              </button>
            )}
            {onRemove && (
              <button type="button" onClick={onRemove} className="grid size-11 place-items-center rounded text-red-800 hover:bg-red-50" aria-label={t("names.remove", { n: index + 1 })}>
                <Trash2 className="size-5" aria-hidden />
              </button>
            )}
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t("names.given")}>
          {(p) => <TextInput {...p} {...withNameError(p)} data-autofocus={autoFocus || undefined} autoComplete="off" lang={lang} dir={dir} value={value.given_name ?? ""} onChange={(e) => onText({ given_name: e.target.value }, e.target.value)} />}
        </Field>
        <Field label={t("names.surname")}>
          {(p) => <TextInput {...p} {...withNameError(p)} autoComplete="off" lang={lang} dir={dir} value={value.surname ?? ""} onChange={(e) => onText({ surname: e.target.value }, e.target.value)} />}
        </Field>
      </div>
      {onAddName && !value.suggestion && <TransliterationSuggestion name={value} onAdd={onAddName} />}
      {value.suggestion && <p className="mt-2 text-sm text-ink-muted">{t("translit.suggestedConfirmed")}</p>}
      {extras === "here" && (
        <>
          <button type="button" className="mt-2 inline-flex min-h-11 items-center gap-1 text-base font-medium text-kumkum-800" aria-expanded={more} onClick={() => setMore(!more)}>
            {more ? <ChevronDown className="size-5" aria-hidden /> : <ChevronRight className="size-5" aria-hidden />}
            {t("ppl.name.more")}
          </button>
          {more && <NameExtras value={value} onChange={onChange} />}
        </>
      )}
      {error && (
        <p id={errId} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Whether anything beyond the given name and surname is filled in, so a form can open to show it. */
export function nameExtrasHaveContent(n: NameDraft): boolean {
  return [n.middle_names, n.full_name_as_recorded, n.romanized_value, n.patronymic, n.matronymic, n.family_house_name, n.village_prefix, n.honorific_prefix, n.honorific_suffix].some((v) => !!v?.trim());
}

/** Middle name, kind of name, script, evidence, and the parts only some families use. */
export function NameExtras({ value, onChange }: { value: NameDraft; onChange: (n: NameDraft) => void }) {
  const { t } = useTranslation();
  const { set, onText, lang, dir } = useNameSetters(value, onChange);
  const scriptValue = `${value.language ?? ""}|${value.script ?? ""}`;
  const knownScript = SCRIPTS.some((s) => `${s.language}|${s.script}` === scriptValue);
  return (
    <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
      <Field label={t("names.middle")}>
        {(p) => <TextInput {...p} lang={lang} dir={dir} value={value.middle_names ?? ""} onChange={(e) => onText({ middle_names: e.target.value }, e.target.value)} />}
      </Field>
      <Field label={t("names.type")}>
        {(p) => (
          <Select {...p} value={value.type ?? "birth"} onChange={(e) => set({ type: e.target.value as NameType })}>
            {NAME_TYPES.map((nt) => (
              <option key={nt} value={nt}>
                {t(`enum.nameType.${nt}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {value.type === "historical" && (
        <div className="sm:col-span-2">
          <NameYears value={value} onChange={(date_range) => set({ date_range })} />
        </div>
      )}
      {(
        [
          ["patronymic", "names.patronymic"],
          ["matronymic", "names.matronymic"],
          ["family_house_name", "names.familyHouse"],
          ["village_prefix", "names.villagePrefix"],
          ["honorific_prefix", "names.honorificPrefix"],
          ["honorific_suffix", "names.honorificSuffix"],
        ] as const
      ).map(([k, label]) =>
        k === "honorific_prefix" ? (
          <SmartSelect key={k} vocabulary="honorific" linkable={false} label={t(label)} lang={lang} dir={dir} text={value.honorific_prefix ?? ""} onChange={(v) => onText({ honorific_prefix: v }, v)} />
        ) : (
          <Field key={k} label={t(label)}>
            {(p) => <TextInput {...p} lang={lang} dir={dir} value={(value[k] as string | null | undefined) ?? ""} onChange={(e) => onText({ [k]: e.target.value }, e.target.value)} />}
          </Field>
        ),
      )}
      <Field label={t("names.fullAsRecorded")} hint={t("names.fullAsRecordedHint")} className="sm:col-span-2">
        {(p) => <TextInput {...p} lang={lang} dir={dir} value={value.full_name_as_recorded ?? ""} onChange={(e) => onText({ full_name_as_recorded: e.target.value }, e.target.value)} />}
      </Field>
      <Field label={t("names.romanized")} hint={t("names.romanizedHint")}>
        {(p) => <TextInput {...p} lang="en" value={value.romanized_value ?? ""} onChange={(e) => set({ romanized_value: e.target.value })} />}
      </Field>
      <Field label={t("names.script")} hint={t("names.scriptHint")}>
        {(p) => (
          <Select
            {...p}
            value={scriptValue}
            onChange={(e) => {
              const [language, script] = e.target.value.split("|");
              set({ language: language || null, script: script || null });
            }}
          >
            {!knownScript && <option value={scriptValue}>{`${value.language ?? "?"} / ${value.script ?? "?"}`}</option>}
            {SCRIPTS.map((s) => (
              <option key={`${s.language}|${s.script}`} value={`${s.language}|${s.script}`}>
                {s.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t("names.evidence")}>
        {(p) => (
          <Select {...p} value={value.evidence_status ?? "USER_ASSERTION"} onChange={(e) => set({ evidence_status: e.target.value as EvidenceStatus })}>
            {EVIDENCE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`enum.evidence.${s}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
    </div>
  );
}

type YearRange = NonNullable<NameDraft["date_range"]>;

const yearOf = (d: unknown): string => {
  const y = d && typeof d === "object" && "year" in d ? (d as { year?: number | null }).year : null;
  return y ? String(y) : "";
};

/**
 * When a former surname was used ("Sharma until 1950, then Upadhyay"), as years (ADR-0026 §2).
 * Shown on the profile as a timeline of names.
 */
function NameYears({ value, onChange }: { value: NameDraft; onChange: (r: YearRange | null) => void }) {
  const { t } = useTranslation();
  const range = (value.date_range ?? {}) as Record<string, unknown>;
  const set = (key: "from" | "to", year: string) => {
    const next: Record<string, unknown> = { ...range };
    const y = Number.parseInt(year, 10);
    if (year && Number.isFinite(y) && y > 0) next[key] = { precision: "year_only", year: y };
    else delete next[key];
    onChange(Object.keys(next).length ? (next as YearRange) : null);
  };
  return (
    <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
      <Field label={t("names.usedFrom")}>
        {(p) => <TextInput {...p} inputMode="numeric" pattern="[0-9]*" maxLength={4} value={yearOf(range.from)} onChange={(e) => set("from", e.target.value.replace(/\D/g, ""))} />}
      </Field>
      <Field label={t("names.usedUntil")}>
        {(p) => <TextInput {...p} inputMode="numeric" pattern="[0-9]*" maxLength={4} value={yearOf(range.to)} onChange={(e) => set("to", e.target.value.replace(/\D/g, ""))} />}
      </Field>
    </div>
  );
}
