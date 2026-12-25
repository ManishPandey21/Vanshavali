import type { TFunction } from "i18next";
import type { QuestionKind, QuestionSuggestion } from "../../api/types";
import { describeChain } from "../../lib/kinship";

export const QUESTION_KINDS: readonly QuestionKind[] = [
  "birth_date",
  "birth_place",
  "father_name",
  "mother_name",
  "spouse_name",
  "native_village",
  "occupation",
  "death_date",
  "memory",
  "free_text",
];
export const isDateKind = (k: QuestionKind) => k === "birth_date" || k === "death_date";
export const isLongKind = (k: QuestionKind) => k === "memory" || k === "free_text";

/** The question as the relative reads it: about "you", or about the name the asker chose. */
export function questionText(
  t: TFunction,
  q: { kind: QuestionKind; subject_label?: string | null; about_recipient?: boolean; custom_text?: string | null },
): string {
  if (q.kind === "free_text") return q.custom_text ?? "";
  if (q.about_recipient || !q.subject_label) return t(`askRelative.questionYou.${q.kind}`);
  return t(`askRelative.question.${q.kind}`, { name: q.subject_label });
}

/** The first name alone, skipping a title such as "Smt.". A living person's full name is never sent. */
export function firstName(displayName: string): string {
  const words = displayName.trim().split(/\s+/);
  return words.find((w) => !/[.॰]$/.test(w)) ?? words[0] ?? "";
}

/**
 * What the user calls this person: the server's word for their language ("दादा", or "Dada" when the
 * page is in English), else a short plain description; null for a distant relative without a word.
 */
export function kinWord(rel: QuestionSuggestion["relationship"], lang: string): string | null {
  if (!rel) return null;
  const hindi = lang.startsWith("hi");
  const term = rel.terms?.[0];
  if (term) {
    const word = hindi ? term.term : (term.transliteration ?? term.term);
    return word.charAt(0).toUpperCase() + word.slice(1);
  }
  if ((rel.chain?.length ?? 0) > 2) return null;
  const word = hindi ? describeChain(rel.chain ?? [], "hi") : rel.label;
  return word ? word.charAt(0).toUpperCase() + word.slice(1) : null;
}

/**
 * The same person in a sentence of the given language. In English "your father", not "Pita", unless
 * the family chose a word of its own; `owner` is "my" in a message the user sends to somebody else.
 */
export function kinPhrase(rel: QuestionSuggestion["relationship"], lang: string, owner: "your" | "my" = "your"): string | null {
  const word = kinWord(rel, lang);
  if (!rel || lang.startsWith("hi") || rel.terms?.[0]?.family_word) return word;
  if (!rel.label || (!word && (rel.chain?.length ?? 0) > 2)) return word;
  return `${owner} ${rel.label}`;
}
