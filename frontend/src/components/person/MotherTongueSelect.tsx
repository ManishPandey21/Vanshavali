import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { PenLine } from "lucide-react";
import type { VocabularyTerm } from "../../api/types";
import { useVocabulary } from "../../api/hooks/vocabularies";
import { useTreeCtx } from "../../lib/tree-context";
import { useDebounced } from "../../lib/useDebounced";
import { Combobox, type ComboOption } from "../ui/Combobox";
import { Field, TextInput } from "../ui/form";

/** ADR-0041: what the user has picked. `query` is the text in the search box. */
export interface MotherTongueDraft {
  query: string;
  /** the chosen list entry, or null */
  code: string | null;
  /** "Other" chosen: the language is typed into `otherText` */
  other: boolean;
  otherText: string;
}

export function emptyMotherTongue(): MotherTongueDraft {
  return { query: "", code: null, other: false, otherText: "" };
}

/** The editor's starting state for a stored value: a list entry, or a language entered under "Other". */
export function motherTongueFrom(label: string | null | undefined, code: string | null | undefined): MotherTongueDraft {
  if (!label) return emptyMotherTongue();
  return code ? { query: label, code, other: false, otherText: "" } : { query: "", code: null, other: true, otherText: label };
}

/** An i18n key, or null when the value can be saved (an untouched field is valid). */
export function motherTongueError(d: MotherTongueDraft): string | null {
  if (d.other) return d.otherText.trim() ? null : "motherTongue.err.otherRequired";
  if (d.query.trim() && !d.code) return "motherTongue.err.choose";
  return null;
}

/** The API's two fields (ADR-0041); `null`s clear a stored value. */
export function motherTongueBody(d: MotherTongueDraft): { mother_tongue: string | null; mother_tongue_code: string | null } {
  if (d.other) return { mother_tongue: d.otherText.trim() || null, mother_tongue_code: null };
  if (d.code && d.query.trim()) return { mother_tongue: d.query.trim(), mother_tongue_code: d.code };
  return { mother_tongue: null, mother_tongue_code: null };
}

type Choice = { kind: "term"; term: VocabularyTerm } | { kind: "other" };

/**
 * Searchable list of the languages spoken in India (master-data vocabulary `mother_tongue`) with
 * "Other" for a language that is not listed. Typing only searches: a value counts once a list
 * entry or "Other" is chosen. If the vocabulary service is unavailable, the field is plain text
 * (no static list, ADR-0026 §8) and is saved as an "Other" language.
 */
export function MotherTongueSelect({ value, onChange, showErrors, autoFocus }: { value: MotherTongueDraft; onChange: (d: MotherTongueDraft) => void; showErrors: boolean; autoFocus?: boolean }) {
  const { t, i18n } = useTranslation();
  const { treeId } = useTreeCtx();
  const uiLang = i18n.language.startsWith("hi") ? "hi" : "en";
  const searching = value.other || value.code ? "" : value.query.trim();
  const q = useDebounced(searching, 200);
  const terms = useVocabulary(treeId, "mother_tongue", q, uiLang);
  const usable = !terms.isError && (terms.isPending || (Array.isArray(terms.data?.items) && !!terms.data?.vocabulary));
  const otherLabel = t("motherTongue.other");
  const error = showErrors && (usable || value.other) ? motherTongueError(value) : null;
  useEffect(() => {
    if (!usable && !value.other && value.query.trim()) {
      onChange({ query: otherLabel, code: null, other: true, otherText: value.query });
    }
  }, [usable, value, onChange, otherLabel]);

  const options = useMemo<ComboOption<Choice>[]>(() => {
    const items = Array.isArray(terms.data?.items) ? terms.data.items : [];
    const opts: ComboOption<Choice>[] = items.map((term) => ({
      key: term.code,
      value: { kind: "term", term },
      textValue: term.label,
      label: (
        <span className="flex flex-wrap items-baseline gap-2">
          <span lang={uiLang}>{term.label}</span>
          {uiLang === "en" && term.labels.hi && (
            <span className="text-xs text-ink-muted" lang="hi">
              {term.labels.hi}
            </span>
          )}
          {uiLang !== "en" && term.labels.en && term.labels.en !== term.label && <span className="text-xs text-ink-muted">{term.labels.en}</span>}
        </span>
      ),
    }));
    // always offered last, whatever was typed, so a language missing from the list is never a dead end
    opts.push({
      key: "__other",
      value: { kind: "other" },
      textValue: otherLabel,
      label: (
        <span className="flex items-center gap-2 font-medium text-kumkum-800">
          <PenLine className="size-4" aria-hidden />
          {otherLabel}
        </span>
      ),
    });
    return opts;
  }, [terms.data, uiLang, otherLabel]);

  if (!usable) {
    return (
      <Field label={t("motherTongue.label")} hint={t("motherTongue.hint")} error={error ? t(error) : null}>
        {(p) => <TextInput {...p} value={value.other ? value.otherText : value.query} onChange={(e) => onChange(e.target.value.trim() ? { query: otherLabel, code: null, other: true, otherText: e.target.value } : emptyMotherTongue())} />}
      </Field>
    );
  }

  const select = (c: Choice) => {
    if (c.kind === "term") onChange({ query: c.term.label, code: c.term.code, other: false, otherText: "" });
    // keep what was typed as the starting text of the "Other" language: it was not in the list
    else onChange({ query: otherLabel, code: null, other: true, otherText: value.other ? value.otherText : value.query.trim() });
  };

  return (
    <div className="space-y-2">
      <Combobox
        label={t("motherTongue.label")}
        hint={t("motherTongue.hint")}
        error={error === "motherTongue.err.choose" ? t(error) : null}
        placeholder={t("motherTongue.placeholder")}
        text={value.query}
        onTextChange={(s) => onChange({ query: s, code: null, other: false, otherText: "" })}
        options={options}
        onSelect={select}
        loading={terms.isFetching}
        stale={q !== searching || terms.isPlaceholderData}
        inputProps={{ "data-autofocus": autoFocus || undefined }}
      />
      {value.other && (
        <Field label={t("motherTongue.otherName")} error={error === "motherTongue.err.otherRequired" ? t(error) : null}>
          {(p) => <TextInput {...p} maxLength={120} value={value.otherText} onChange={(e) => onChange({ ...value, otherText: e.target.value })} />}
        </Field>
      )}
    </div>
  );
}
