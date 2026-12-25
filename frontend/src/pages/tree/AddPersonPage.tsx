import { useRef, useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Baby, HeartHandshake, UserPlus, Users } from "lucide-react";
import type { PersonSummary } from "../../api/types";
import { useCreatePerson, useFamily, usePerson } from "../../api/hooks/people";
import { usePeopleStats } from "../../api/hooks/home";
import { useTreeCtx } from "../../lib/tree-context";
import { Perm } from "../../lib/permissions";
import { PersonForm, buildPersonCreate, emptyPersonDraft, validatePersonDraft, type PersonDraft } from "../../components/person/PersonForm";
import { PersonPicker } from "../../components/pickers";
import { focusFirstInvalid } from "../../components/ui/form";
import { Button, ButtonLink } from "../../components/ui/Button";
import { ErrorAlert, PageHeader, Spinner } from "../../components/ui/feedback";
import { FamilyConsentGate } from "../../components/consent/FamilyConsent";
import { DuplicatePanel, duplicateCheckFor } from "../../components/review/ReviewParts";
import { AddRelativeDialog, type RelationKind } from "./person/AddRelativeDialog";

/**
 * Add a person: first whose relative they are, then the same short dialog as everywhere else
 * (UX audit B8). The first person of a tree, and someone not yet connected, use the plain form.
 */
export function AddPersonPage() {
  const { treeId, can } = useTreeCtx();
  const stats = usePeopleStats(treeId);
  const first = useRef<boolean | null>(null);
  if (!can(Perm.PERSON_WRITE)) return <Navigate to={`/t/${treeId}/people`} replace />;
  if (stats.isLoading) return <Spinner />;
  // decided once: saving the first person must not swap the form for the chooser before it can move on
  first.current ??= !stats.data?.total;
  return <AddPerson first={first.current} />;
}

function AddPerson({ first }: { first: boolean }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const [unlinked, setUnlinked] = useState(false);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t("people.addTitle")} subtitle={first || unlinked ? t("people.addSubtitle") : t("people.addRelativeSubtitle")} />
      {first || unlinked ? (
        <FamilyConsentGate treeId={treeId}>
          <PlainForm onBack={first ? undefined : () => setUnlinked(false)} />
        </FamilyConsentGate>
      ) : (
        <>
          <ChooseRelative />
          <button type="button" className="mt-4 min-h-11 text-base text-kumkum-800 underline" onClick={() => setUnlinked(true)}>
            {t("people.addUnlinked")}
          </button>
        </>
      )}
    </div>
  );
}

const RELATIONS = [
  { id: "parent", icon: Users },
  { id: "spouse", icon: HeartHandshake },
  { id: "child", icon: Baby },
  { id: "sibling", icon: UserPlus },
] as const satisfies readonly { id: RelationKind; icon: unknown }[];

function ChooseRelative() {
  const { t } = useTranslation();
  const { treeId, tree } = useTreeCtx();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const startId = params.get("of") ?? tree.my_linked_person_id ?? "";
  const start = usePerson(treeId, startId || undefined);
  const [picked, setPicked] = useState<PersonSummary | null | undefined>(undefined);
  const anchor = picked === undefined ? (start.data ?? null) : picked;
  const [relation, setRelation] = useState<RelationKind | null>(null);
  return (
    <section className="card space-y-5 p-5" aria-labelledby="add-relative-of">
      <h2 id="add-relative-of" className="font-display text-xl font-semibold">
        {t("people.addWhose")}
      </h2>
      <PersonPicker treeId={treeId} label={t("people.addAnchor")} value={anchor} onChange={setPicked} />
      <div>
        <p className="text-base font-medium">{anchor ? t("people.addWhoTo", { name: anchor.display_name }) : t("people.addPickFirst")}</p>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {RELATIONS.map(({ id, icon: Icon }) => (
            <button
              key={id}
              type="button"
              disabled={!anchor}
              onClick={() => setRelation(id)}
              className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white p-3 text-base font-semibold text-kumkum-800 hover:border-kumkum-700 hover:bg-kumkum-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Icon className="size-6" aria-hidden />
              {t(`relatives.add.${id}`)}
            </button>
          ))}
        </div>
      </div>
      {anchor && relation && (
        <RelativeDialog anchor={anchor} relation={relation} onRelation={setRelation} onClose={() => setRelation(null)} onAdded={(p) => navigate(`/t/${treeId}/people/${p.id}`)} />
      )}
    </section>
  );
}

/** The dialog needs the anchor's marriages, so that a child goes to the right one. */
function RelativeDialog({ anchor, relation, onRelation, onClose, onAdded }: { anchor: PersonSummary; relation: RelationKind; onRelation: (r: RelationKind) => void; onClose: () => void; onAdded: (p: PersonSummary) => void }) {
  const { treeId } = useTreeCtx();
  const family = useFamily(treeId, anchor.id);
  if (family.isLoading) return <Spinner />;
  if (!family.data) return <ErrorAlert error={family.error} />;
  return <AddRelativeDialog key={relation} anchor={anchor} relation={relation} unions={family.data.unions} onClose={onClose} onAdded={onAdded} onRelationChange={onRelation} />;
}

function PlainForm({ onBack }: { onBack?: () => void }) {
  const { t, i18n } = useTranslation();
  const { treeId, tree } = useTreeCtx();
  const create = useCreatePerson(treeId);
  const navigate = useNavigate();
  const [draft, setDraft] = useState<PersonDraft>(() => emptyPersonDraft(i18n.language));
  const [submitted, setSubmitted] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const errs = validatePersonDraft(draft);
    if (Object.keys(errs).length) {
      setClientError(t("person.err.fixErrors"));
      focusFirstInvalid(e.currentTarget as HTMLFormElement);
      return;
    }
    setClientError(null);
    create.mutate(buildPersonCreate(draft), { onSuccess: (p) => navigate(`/t/${treeId}/people/${p.id}`) });
  };

  return (
    <form onSubmit={submit} noValidate className="card space-y-5 p-5">
      <PersonForm treeId={treeId} draft={draft} onChange={setDraft} showErrors={submitted} treeDefaultPrivacy={tree.default_person_privacy} headingLevel={2} />
      <DuplicatePanel treeId={treeId} check={duplicateCheckFor(draft)} />
      {clientError && (
        <p role="alert" className="field-error text-sm">
          {clientError}
        </p>
      )}
      <ErrorAlert error={create.error} />
      <div className="flex justify-end gap-2 border-t border-stone-200 pt-4">
        {onBack ? (
          <Button variant="secondary" onClick={onBack}>
            {t("common.back")}
          </Button>
        ) : (
          <ButtonLink to={`/t/${treeId}/people`} variant="secondary">
            {t("common.cancel")}
          </ButtonLink>
        )}
        <Button type="submit" loading={create.isPending}>
          {t("people.save")}
        </Button>
      </div>
    </form>
  );
}
