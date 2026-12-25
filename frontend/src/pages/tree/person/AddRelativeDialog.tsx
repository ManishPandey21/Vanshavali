import { DuplicatePanel, duplicateCheckFor } from "../../../components/review/ReviewParts";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Users } from "lucide-react";
import type { GenealogicalDate, PersonSummary, RelationshipType, RelativeIn, SexAtBirth, UnionOut } from "../../../api/types";
import { useAddRelative, useFamily } from "../../../api/hooks/people";
import { useTreeCtx } from "../../../lib/tree-context";
import { emptyDate, normalizeDate, validateDate } from "../../../lib/dates";
import { GenealogicalDateEditor } from "../../../components/dates/GenealogicalDateEditor";
import { useAgeWarning } from "../../../components/dates/useAgeWarning";
import { PersonPicker } from "../../../components/pickers";
import {
  PersonForm,
  buildPersonCreate,
  emptyPersonDraft,
  hasDate,
  validatePersonDraft,
  type PersonDraft,
} from "../../../components/person/PersonForm";
import { Button } from "../../../components/ui/Button";
import { Dialog } from "../../../components/ui/Dialog";
import { ErrorAlert } from "../../../components/ui/feedback";
import { Field, Select, TextInput, focusFirstInvalid } from "../../../components/ui/form";
import { FamilyConsentGate } from "../../../components/consent/FamilyConsent";

export type RelationKind = "parent" | "spouse" | "child" | "sibling";

export const PARENT_TYPES: RelationshipType[] = ["biological_parent", "adoptive_parent", "step_parent", "foster_parent", "guardian"];
export const UNION_TYPES: RelationshipType[] = ["spouse", "partner", "divorced_spouse", "separated_spouse"];

/**
 * Link a new or existing person as parent / spouse / child / sibling of `anchor`
 * (POST /people/{id}/relatives). For a child, the user chooses which union it belongs to so
 * half-siblings and multiple marriages are modelled correctly. A brother or sister of someone whose
 * parents are recorded is saved as a child of those parents, as Smart Add does (ADR-0020 §3); only
 * without recorded parents are the two linked directly.
 */
export function AddRelativeDialog({
  anchor,
  relation,
  unions,
  initialUnionId,
  initialSex,
  initialMode = "new",
  onClose,
  onAdded,
  onRelationChange,
}: {
  anchor: PersonSummary;
  relation: RelationKind;
  unions: UnionOut[];
  initialUnionId?: string | null;
  /** Pre-selects sex at birth for a new person ("Add father" / "Add mother"); still editable. */
  initialSex?: SexAtBirth;
  initialMode?: "new" | "existing";
  onClose: () => void;
  onAdded?: (p: PersonSummary) => void;
  onRelationChange?: (relation: RelationKind) => void;
}) {
  const { t, i18n } = useTranslation();
  const { treeId, tree } = useTreeCtx();
  const parents = useSiblingParents(treeId, anchor.id, relation === "sibling");
  const [sharedWith, setSharedWith] = useState<"all" | "none" | string>("all");
  const shared = sharedWith === "all" ? parents.people : parents.people.filter((p) => p.id === sharedWith);
  const names = (people: PersonSummary[]) => people.map((p) => p.display_name).join(t("identity.and"));
  const add = useAddRelative(treeId, shared[0]?.id ?? anchor.id);
  const modeName = useId();
  const [mode, setMode] = useState<"new" | "existing">(initialMode);
  const [existing, setExisting] = useState<PersonSummary | null>(null);
  const [draft, setDraft] = useState<PersonDraft>(() => {
    const d = emptyPersonDraft(i18n.language);
    if (relation === "parent" || relation === "spouse") d.profile_status = "unknown";
    if (initialSex) d.sex_at_birth = initialSex;
    return d;
  });
  const [relType, setRelType] = useState<RelationshipType>(relation === "spouse" ? "spouse" : "biological_parent");
  const [subtype, setSubtype] = useState("");
  // Unions with a hidden partner carry no relationship id and cannot be chosen.
  const visibleUnions = unions.filter((u): u is UnionOut & { relationship: NonNullable<UnionOut["relationship"]> } => !!u.relationship);
  const [unionId, setUnionId] = useState<string>(initialUnionId ?? visibleUnions[0]?.relationship.id ?? "");
  const [startDate, setStartDate] = useState<GenealogicalDate>(emptyDate());
  const [submitted, setSubmitted] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // adoption, step-family, marriage date: one tap away, because most relatives need none of it (UX audit B8)
  const [relOpen, setRelOpen] = useState(false);

  const { sure, warning } = useAgeWarning(treeId, anchor.display_name);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const form = e.currentTarget as HTMLFormElement;
    if (parents.loading) return;
    const body: RelativeIn = { relation: shared.length ? "child" : relation };
    if (shared.length) body.relationship_type = "biological_parent";
    if (shared.length === 2) {
      if (parents.unionId) body.union_id = parents.unionId;
      else body.other_parent_id = shared[1].id;
    }
    if (mode === "existing") {
      if (!existing) {
        setErr(t("relatives.pickPerson"));
        return;
      }
      body.existing_person_id = existing.id;
    } else {
      if (Object.keys(validatePersonDraft(draft)).length) {
        setErr(t("person.err.fixErrors"));
        focusFirstInvalid(form);
        return;
      }
      body.new_person = buildPersonCreate(draft);
    }
    if (relation === "parent" || relation === "child" || relation === "spouse") body.relationship_type = relType;
    if (relation === "child" && unionId) body.union_id = unionId;
    if ((relation === "parent" || relation === "spouse") && subtype.trim()) body.subtype = subtype.trim();
    if (relation === "spouse" && hasDate(startDate)) {
      if (Object.keys(validateDate(startDate)).length) {
        setRelOpen(true);
        setErr(t("person.err.fixErrors"));
        focusFirstInvalid(form);
        return;
      }
      body.start_date = normalizeDate(startDate);
    }
    setErr(null);
    // a child older than a parent is asked about, never refused (audit item 15)
    if (relation === "parent" || relation === "child" || shared.length) {
      const born = mode === "new" && hasDate(draft.birth.date) ? normalizeDate(draft.birth.date) : null;
      const other = mode === "existing" ? existing?.id : undefined;
      const subject = relation === "parent" ? "parent" : "child";
      for (const p of shared.length ? shared : [anchor])
        if ((born || other) && !(await sure(p.id, { subject, date: born, other_person_id: other }))) return;
    }
    add.mutate(body, {
      onSuccess: (res) => {
        onAdded?.(res.person);
        onClose();
      },
    });
  };

  const typeOptions = relation === "spouse" ? UNION_TYPES : PARENT_TYPES;
  const partnerName = (u: UnionOut) => (u.partner.person ? u.partner.person.display_name : t("person.privatePerson"));

  const unionField = (
    <Field label={t("relatives.union")} hint={t("relatives.unionHint")}>
      {(p) => (
        <Select {...p} value={unionId} onChange={(e) => setUnionId(e.target.value)}>
          {visibleUnions.map((u) => (
            <option key={u.relationship.id} value={u.relationship.id}>
              {t("relatives.withPartner", { name: partnerName(u) })}
            </option>
          ))}
          <option value="">{t("relatives.noUnion")}</option>
        </Select>
      )}
    </Field>
  );

  return (
    <Dialog
      protectChanges
      open
      onClose={onClose}
      size="lg"
      title={t(`relatives.title.${relation}`, { name: anchor.display_name })}
      description={parents.loading ? undefined : t(parents.people.length ? "relatives.desc.siblingShared" : `relatives.desc.${relation}`)}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="relative-form" loading={add.isPending || parents.loading} disabled={!!parents.error}>
            {t(`relatives.submit.${relation}`)}
          </Button>
        </>
      }
    >
      <form id="relative-form" onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
        {onRelationChange && <Field label={t("everyday.chooseRelationship")}>{(p) => <Select {...p} value={relation} onChange={(e) => onRelationChange(e.target.value as RelationKind)}>{(["parent", "spouse", "child", "sibling"] as const).map((r) => <option key={r} value={r}>{t(`relatives.add.${r}`)}</option>)}</Select>}</Field>}
        <fieldset>
          <legend className="label">{t("relatives.who")}</legend>
          <div className="flex flex-wrap gap-x-6 text-base">
            <label className="inline-flex min-h-11 items-center gap-2">
              <input type="radio" name={modeName} className="size-5 accent-kumkum-700" checked={mode === "new"} onChange={() => setMode("new")} />
              {t("relatives.newPerson")}
            </label>
            <label className="inline-flex min-h-11 items-center gap-2">
              <input type="radio" name={modeName} className="size-5 accent-kumkum-700" checked={mode === "existing"} onChange={() => setMode("existing")} />
              {t("relatives.existingPerson")}
            </label>
          </div>
        </fieldset>

        {relation === "child" && visibleUnions.length > 1 && unionField}
        <ErrorAlert error={parents.error} />
        {parents.people.length > 0 && (
          <div className="rounded-lg border border-kumkum-200 bg-kumkum-50 px-3 py-2">
            <p role="status" data-testid="sibling-parents" className="flex items-center gap-2 font-semibold [overflow-wrap:anywhere]">
              <Users className="size-5 shrink-0 text-kumkum-700" aria-hidden />
              {shared.length ? t(shared.length < parents.people.length ? "relatives.sib.onlyOf" : "relatives.sib.childOf", { names: names(shared) }) : t("relatives.sib.noneNow")}
            </p>
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center text-base font-medium text-kumkum-800">{t("relatives.more.sibling")}</summary>
              <div role="radiogroup" aria-label={t("relatives.sib.label")} className="pb-1">
                {[
                  ["all", t("relatives.sib.childOf", { names: names(parents.people) })],
                  ...(parents.people.length > 1 ? parents.people.map((p) => [p.id, t("relatives.sib.onlyOf", { names: p.display_name })]) : []),
                  ["none", t("relatives.sib.none")],
                ].map(([value, text]) => (
                  <label key={value} className="flex min-h-11 items-center gap-2 text-base [overflow-wrap:anywhere]">
                    <input type="radio" name={`${modeName}-parents`} className="size-5 shrink-0 accent-kumkum-700" checked={sharedWith === value} onChange={() => setSharedWith(value)} />
                    {text}
                  </label>
                ))}
              </div>
            </details>
          </div>
        )}

        {mode === "existing" ? (
          <PersonPicker treeId={treeId} label={t("relatives.findPerson")} value={existing} onChange={setExisting} excludeIds={[anchor.id, ...parents.people.map((p) => p.id)]} />
        ) : (
          <FamilyConsentGate treeId={treeId}>
            <PersonForm treeId={treeId} draft={draft} onChange={setDraft} showErrors={submitted} compact treeDefaultPrivacy={tree.default_person_privacy} />
            <DuplicatePanel
              treeId={treeId}
              check={duplicateCheckFor(draft, {
                parentIds: relation === "child" ? [anchor.id] : shared.map((p) => p.id),
                spouseIds: relation === "spouse" ? [anchor.id] : [],
                excludeIds: [anchor.id],
              })}
              onUse={(p) => {
                setExisting({ id: p.id, display_name: p.display_name } as PersonSummary);
                setMode("existing");
              }}
            />
          </FamilyConsentGate>
        )}
        {relation !== "sibling" && (
          <details className="rounded-lg border border-stone-200 px-3 py-2" open={relOpen} onToggle={(e) => setRelOpen(e.currentTarget.open)}>
            <summary className="flex min-h-11 cursor-pointer items-center text-base font-medium text-kumkum-800">{t(`relatives.more.${relation}`)}</summary>
            <div className="grid grid-cols-1 gap-3 py-2 sm:grid-cols-2">
              <Field label={t("relatives.relType")}>
                {(p) => (
                  <Select {...p} value={relType} onChange={(e) => setRelType(e.target.value as RelationshipType)}>
                    {typeOptions.map((rt) => (
                      <option key={rt} value={rt}>
                        {t(`enum.relType.${rt}`)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              {relation === "child" ? (
                visibleUnions.length <= 1 && unionField
              ) : (
                <Field label={t("relatives.subtype")} hint={t("relatives.subtypeHint")}>
                  {(p) => <TextInput {...p} value={subtype} onChange={(e) => setSubtype(e.target.value)} />}
                </Field>
              )}
              {relation === "spouse" && (
                <div className="sm:col-span-2">
                  <GenealogicalDateEditor legend={t("relatives.unionStart")} value={startDate} onChange={setStartDate} showErrors={submitted && hasDate(startDate)} />
                </div>
              )}
            </div>
          </details>
        )}
        {err && (
          <p role="alert" className="field-error text-sm">
            {err}
          </p>
        )}
        <ErrorAlert error={add.error} />
      </form>
      {warning}
    </Dialog>
  );
}

/**
 * The recorded parents a new brother or sister shares, by the rule Smart Add uses (ADR-0020 §3): the
 * biological parents, and only when none of them is hidden from the reader. A sibling through a
 * parent the reader may not see is linked directly, so nothing about that parent is claimed.
 */
function useSiblingParents(treeId: string, anchorId: string, wanted: boolean) {
  // a family read earlier is still in the cache when it is not wanted here: a wife must not become a sister
  const family = useFamily(treeId, anchorId, [], wanted);
  const born = (wanted ? (family.data?.parents ?? []) : []).filter((r) => r.relationship_type === "biological_parent" || r.hidden || !r.person);
  const people = born.every((r) => r.person) ? born.flatMap((r) => r.person ?? []).slice(0, 2) : [];
  // the marriage the child is recorded under, so the tree hangs them where their brothers and sisters are
  const first = useFamily(treeId, people[0]?.id ?? "", [], wanted && people.length === 2);
  const unionId = first.data?.unions.find((u) => u.partner.person?.id === people[1]?.id)?.relationship?.id;
  return { people, unionId, loading: wanted && (family.isLoading || first.isLoading), error: wanted ? family.error : null };
}
