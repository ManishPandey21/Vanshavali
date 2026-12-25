import { useTranslation } from "react-i18next";
import type { PersonSummary } from "../../api/types";
import { usePersonContext } from "../../api/hooks/home";
import { relationText } from "../../lib/kinship";
import { useOptionalTreeId } from "../../lib/tree-context";

/** "दादा · Grandfather": what they are to the reader. Nothing until the reader's own profile is linked. */
export function PersonRelation({ personId, className = "" }: { personId: string; className?: string }) {
  const { i18n } = useTranslation();
  const context = usePersonContext(useOptionalTreeId() ?? "", personId, i18n.language);
  const text = relationText(context.data?.relation, i18n.language);
  if (!text) return null;
  return (
    <span data-relation className={`font-medium text-kumkum-800 ${className}`}>
      <span lang={text.wordLang}>{text.word}</span>
      {text.plain && <span className="inline-block first-letter:uppercase"> · {text.plain}</span>}
    </span>
  );
}

/**
 * "son of Ramesh and Sita · Rampur": tells three people called Deepak Joshi apart (audit item 42).
 * Falls back to the partner when no parent is recorded. Renders nothing when nothing is known.
 */
export function PersonIdentity({ person, className = "" }: { person: Pick<PersonSummary, "id" | "sex_at_birth">; className?: string }) {
  const { t, i18n } = useTranslation();
  const { data } = usePersonContext(useOptionalTreeId() ?? "", person.id, i18n.language);
  if (!data) return null;
  const sex = person.sex_at_birth === "male" || person.sex_at_birth === "female" ? person.sex_at_birth : "other";
  const parents = data.parents ?? [];
  const who = parents.length ? t(`identity.childOf.${sex}`, { names: parents.join(t("identity.and")) }) : data.partner ? t(`identity.partnerOf.${sex}`, { name: data.partner }) : null;
  const text = [who, data.place].filter(Boolean).join(" · ");
  return text ? (
    <span data-identity className={className}>
      {text}
    </span>
  ) : null;
}
