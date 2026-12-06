import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../../api/client";
import type { RelationshipOut, RelationshipType, PersonSummary, EvidenceStatus } from "../../../api/types";
import { useFamily, usePerson } from "../../../api/hooks/people";
import { useTreeCtx } from "../../../lib/tree-context";
import { PARENT_TYPES, UNION_TYPES } from "./AddRelativeDialog";
import { PersonPicker } from "../../../components/pickers";
import { EVIDENCE_STATUSES } from "../../../components/person/NameFields";
import { Button } from "../../../components/ui/Button";
import { Dialog } from "../../../components/ui/Dialog";
import { ErrorAlert, Spinner } from "../../../components/ui/feedback";
import { Field, Select, TextArea, TextInput } from "../../../components/ui/form";

export function RelationshipDialog({ relationshipId, onClose }: { relationshipId: string; onClose: () => void }) {
  const { treeId } = useTreeCtx();
  const q = useQuery({ queryKey: ["tree", treeId, "relationship", relationshipId], queryFn: () => api.get<RelationshipOut>(`/trees/${treeId}/relationships/${relationshipId}`) });
  const { t } = useTranslation();
  return <Dialog open protectChanges onClose={onClose} title={t("everyday.editRelationship")} size="lg">
    {q.isLoading && <Spinner />}<ErrorAlert error={q.error} />
    {q.data && <RelationshipEditor key={q.data.id} original={q.data} onClose={onClose} />}
  </Dialog>;
}

function RelationshipEditor({ original, onClose }: { original: RelationshipOut; onClose: () => void }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const qc = useQueryClient();
  const a = usePerson(treeId, original.person_a_id), b = usePerson(treeId, original.person_b_id);
  const [type, setType] = useState<RelationshipType>(original.type);
  const [subtype, setSubtype] = useState(original.subtype ?? "");
  const [notes, setNotes] = useState(original.notes ?? "");
  const [evidence, setEvidence] = useState(original.evidence_status);
  const [replacementA, setA] = useState<PersonSummary | null>(null), [replacementB, setB] = useState<PersonSummary | null>(null);
  const [unionId, setUnionId] = useState(original.union_id ?? "");
  const family = useFamily(treeId, replacementA?.id ?? original.person_a_id);
  const mutation = useMutation({
    mutationFn: () => api.post<RelationshipOut>(`/trees/${treeId}/relationships/${original.id}/correct`, {
      expected_revision: original.revision, start_date: original.start_date, end_date: original.end_date, union_order: original.union_order, legal_status: original.legal_status, confidence: original.confidence, lineage: type === original.type ? original.lineage : null, type, subtype: subtype.trim() || null, notes: notes.trim() || null,
      evidence_status: evidence, person_a_id: replacementA?.id ?? original.person_a_id, person_b_id: replacementB?.id ?? original.person_b_id,
      union_id: PARENT_TYPES.includes(type) ? unionId || null : null,
    }),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["tree", treeId] }); onClose(); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); mutation.mutate(); };
  const nameA = replacementA?.display_name ?? a.data?.display_name ?? "…", nameB = replacementB?.display_name ?? b.data?.display_name ?? "…";
  return <form onSubmit={submit} className="space-y-4">
    <p>{t("everyday.connection", { a: nameA, b: nameB })}</p>
    <p className="text-sm text-ink-muted">{t("everyday.relationReview")}</p>
    <Field label={t("relatives.relType")}>{(p) => <Select {...p} value={type} onChange={(e) => setType(e.target.value as RelationshipType)}>
      {[...PARENT_TYPES, ...UNION_TYPES, "sibling" as const].map((value) => <option key={value} value={value}>{t(`enum.relType.${value}`)}</option>)}
    </Select>}</Field>
    <p role="status" className="rounded-lg bg-parchment-deep p-3 text-sm">{nameA} → {t(`enum.relType.${type}`)} → {nameB}</p>
    <details><summary className="cursor-pointer text-sm font-semibold">{t("everyday.replacePerson")}</summary>
      <p className="my-2 text-sm text-ink-muted">{t("everyday.replaceHint")}</p>
      <PersonPicker treeId={treeId} label={PARENT_TYPES.includes(type) ? t("everyday.parent") : t("everyday.firstPerson")} value={replacementA} onChange={setA} excludeIds={[replacementB?.id ?? original.person_b_id]} />
      <PersonPicker treeId={treeId} label={PARENT_TYPES.includes(type) ? t("everyday.child") : t("everyday.secondPerson")} value={replacementB} onChange={setB} excludeIds={[replacementA?.id ?? original.person_a_id]} />
    </details>
    {PARENT_TYPES.includes(type) && <Field label={t("everyday.childGrouping")}>{(p) => <Select {...p} value={unionId} onChange={(e) => setUnionId(e.target.value)}>
      <option value="">{t("everyday.noGrouping")}</option>
      {(family.data?.unions ?? []).filter((u) => u.relationship).map((u) => <option key={u.relationship!.id} value={u.relationship!.id}>{nameA} + {u.partner.person?.display_name ?? t("person.privatePerson")}</option>)}
    </Select>}</Field>}
    <Field label={t("events.subtype")}>{(p) => <TextInput {...p} value={subtype} onChange={(e) => setSubtype(e.target.value)} />}</Field>
    <Field label={t("names.evidence")}>{(p) => <Select {...p} value={evidence} onChange={(e) => setEvidence(e.target.value as EvidenceStatus)}>{EVIDENCE_STATUSES.map((v) => <option key={v} value={v}>{t(`enum.evidence.${v}`)}</option>)}</Select>}</Field>
    <Field label={t("person.notes")}>{(p) => <TextArea {...p} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
    <ErrorAlert error={mutation.error || a.error || b.error} />
    <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" loading={mutation.isPending} disabled={!a.data || !b.data}>{t("common.save")}</Button></div>
  </form>;
}
