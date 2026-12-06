import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { PersonOut, EventOut } from "../../../api/types";
import { usePersonEvents } from "../../../api/hooks/people";
import { useHeritage } from "../../../api/hooks/heritage";
import { useTreeCtx } from "../../../lib/tree-context";
import { RedactionNotice } from "../../../components/person/badges";
import { Button } from "../../../components/ui/Button";
import { ErrorAlert } from "../../../components/ui/feedback";
import { AssertionDialog } from "../../../components/heritage/HeritageProfile";
import { EventDialog } from "./EventDialog";

/** Publicly permitted summaries only; postal addresses remain in the protected basic editor. */
export function PlacesSummary({ person, canWrite }: { person: PersonOut; canWrite: boolean }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const subject = { kind: "person" as const, id: person.id };
  const heritage = useHeritage(treeId, subject);
  const events = usePersonEvents(treeId, person.id);
  const village = heritage.data?.attributes?.find((a) => a.attribute === "ancestral_village")?.preferred;
  const current = (events.data ?? []).filter((e) => e.type === "residence" && e.is_current_residence && !e.redacted_fields?.includes("address"))
    .sort((a, b) => Number(b.is_primary_residence) - Number(a.is_primary_residence));
  const [editingVillage, setEditingVillage] = useState(false);
  const [residence, setResidence] = useState<EventOut | "new" | null>(null);
  return <section aria-labelledby="overview-places" className="card p-4">
    <h2 id="overview-places" className="font-display text-lg font-semibold">{t("everyday.places")}</h2>
    <p className="my-2 text-sm text-ink-muted">{t("everyday.locationHint")}</p>
    <ErrorAlert error={heritage.error || events.error} />
    <dl className="space-y-3 text-sm">
      <div><dt className="font-semibold">{t("person.birthPlace")}</dt><dd>{person.redacted_fields?.includes("birth_place_detail") || person.birth?.redacted_fields?.includes("birth_place_detail") ? <RedactionNotice /> : person.birth?.place_as_recorded || person.birth?.place_name || t("person.notRecorded")}</dd></div>
      <div><dt className="font-semibold">{t("everyday.currentLocation")}</dt><dd>
        {current.length === 0 ? t("person.notRecorded") : <ul>{current.map((e) => <li key={e.id} className="flex flex-wrap items-center gap-2 py-1">
          <span>{e.place_as_recorded || e.place_name || t("person.notRecorded")}{e.is_primary_residence ? ` · ${t("everyday.primary")}` : ""}</span>
          {person.can_edit && <Button size="sm" variant="ghost" onClick={() => setResidence(e)}>{t("common.edit")}</Button>}
        </li>)}</ul>}
        {person.can_edit && <Button size="sm" variant="secondary" onClick={() => setResidence("new")}>{t("everyday.addResidence")}</Button>}
      </dd></div>
      <div><dt className="font-semibold">{t("everyday.ancestralVillage")}</dt><dd className="flex flex-wrap items-center gap-2">
        <span>{village?.value_text || village?.place_name || t("person.notRecorded")}</span>
        {canWrite && heritage.data && <Button size="sm" variant="secondary" onClick={() => setEditingVillage(true)}>{t("everyday.editVillage")}</Button>}
      </dd></div>
    </dl>
    {residence && <EventDialog personId={person.id} event={residence === "new" ? null : residence} initialType="residence" onClose={() => setResidence(null)} />}
    {editingVillage && <AssertionDialog subject={subject} attribute="ancestral_village" assertion={village ?? null} gotraCode={null} onClose={() => setEditingVillage(false)} />}
  </section>;
}
