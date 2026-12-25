import type { PersonSummary } from "../../api/types";
import { useTranslation } from "react-i18next";
import { lifespan } from "../../lib/dates";
import { dirOfText, langOfText } from "../../lib/names";
import { PersonAvatar } from "./PersonAvatar";
import { PersonIdentity } from "./PersonIdentity";

/**
 * One person in a list to choose from: photo, name, years, and "son of … · village" underneath, so
 * two people with the same name can be told apart before choosing (audit item 42).
 */
export function PersonOption({ person: p, identity = true }: { person: PersonSummary; /** false while still typing: nothing is asked for yet */ identity?: boolean }) {
  const { t } = useTranslation();
  const years = lifespan(p, t);
  return (
    <span className="flex min-w-0 items-center gap-3">
      <PersonAvatar name={p.display_name} sex={p.sex_at_birth} photoId={p.portrait_document_id} size="sm" />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <span className="font-medium" lang={langOfText(p.display_name)} dir={dirOfText(p.display_name)}>
          {p.display_name}
        </span>
        {years && <span className="text-sm text-ink-muted"> ({years})</span>}
        {identity && <PersonIdentity person={p} className="block text-sm text-ink-muted" />}
      </span>
    </span>
  );
}
