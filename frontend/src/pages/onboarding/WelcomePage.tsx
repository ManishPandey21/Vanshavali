import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Check, EyeOff, Lock, ShieldCheck, Trash2, Users } from "lucide-react";
import { useMe } from "../../api/hooks/auth";
import { useAttest } from "../../api/hooks/onboarding";
import { useNotJoined } from "../../api/hooks/home";
import { treeKeys, useCreateTree, useTree, useUpdateTree } from "../../api/hooks/trees";
import { api } from "../../api/client";
import type { ClaimOut, Page, PersonCreate, PersonOut, PersonSummary, ProfileStatus, RelativeOut, SexAtBirth, StatementOut, TreeOut } from "../../api/types";
import { ChoiceCards } from "../../components/consent/ChoiceCards";
import { FamilyMoment } from "../../components/consent/FamilyMoment";
import { ClaimInviteShare } from "../../components/consent/ClaimInviteShare";
import { AllRemindersSwitch } from "../../components/reminders/AllRemindersSwitch";
import { StatementCheckbox } from "../../components/consent/FamilyConsent";
import { Button, ButtonLink } from "../../components/ui/Button";
import { ErrorAlert, PageHeader, Spinner } from "../../components/ui/feedback";
import { Field, Fieldset, Select, TextInput, focusFirstInvalid } from "../../components/ui/form";
import { clearDraft, loadDraft, splitFullName, type TreeDraft } from "../../lib/treeDraft";

type Step = "notice" | "tree" | "family" | "invite";
const STEPS: Step[] = ["notice", "tree", "family", "invite"];

/** The step and the tree stand in the address, so a refresh or the Back button lands in the same place. */
const stepUrl = (step: Step, treeId?: string) => `/welcome?${new URLSearchParams({ step, ...(treeId ? { tree: treeId } : {}) }).toString()}`;

interface RelativeDraft {
  given: string;
  surname: string;
  status: ProfileStatus;
}

export interface AddedRelative {
  id: string;
  name: string;
  living: boolean;
}

const splitName = splitFullName;

/** A relative typed on the landing page; a lone given name inherits the family surname. */
function fromDraft(full: string, surname: string, status: ProfileStatus): RelativeDraft {
  const n = splitFullName(full);
  return n.surname ? { ...n, status } : { given: n.given, surname, status };
}

function personBody(given: string, surname: string, status: ProfileStatus, sex?: SexAtBirth): PersonCreate {
  return {
    profile_status: status,
    ...(sex ? { sex_at_birth: sex } : {}),
    names: [{ given_name: given.trim(), surname: surname.trim() || null, is_preferred: true }],
  };
}

/**
 * First-run flow (ADR-0011): a plain-language privacy notice, name the tree, add yourself and
 * your parents behind the family-data consent checkbox, then invite living relatives to join.
 * The address holds the step and the tree (UX audit item 19). Every step uses the ordinary API; the
 * server enforces the consent.
 */
export function WelcomePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const treeId = params.get("tree") ?? undefined;
  const known = useTree(treeId);
  const tree = known.data;
  const asked = STEPS.find((s) => s === params.get("step")) ?? "notice";
  // adding a family needs a tree: without one, or with one that is gone, start by naming it
  const step: Step = (asked === "family" || asked === "invite") && (!treeId || known.isError) ? "tree" : asked;
  const waiting = !!treeId && known.isLoading && step !== "notice";
  const go = (to: Step) => navigate(stepUrl(to, treeId));
  const generations = (useLocation().state as { generations?: number } | null)?.generations ?? 0;
  const [added, setAdded] = useState<AddedRelative[]>([]);
  // Names a visitor sketched on the landing page before signing up ("plant your tree").
  const [draft] = useState<TreeDraft | null>(() => loadDraft());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const index = STEPS.indexOf(step);

  // Move focus to the new step's heading so screen-reader and keyboard users know the page changed.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader eyebrow={t("onboarding.stepOf", { n: index + 1, total: STEPS.length })} title={t("onboarding.title")} />
      <ol className="mb-5 flex gap-2" aria-label={t("onboarding.progress")}>
        {STEPS.map((s, i) => (
          <li key={s} className="flex-1">
            <span className={`block h-1.5 rounded-full ${i <= index ? "bg-kumkum-700" : "bg-stone-200"}`} aria-hidden />
            <span className="sr-only">
              {t(`onboarding.steps.${s}`)}
              {i < index ? `, ${t("onboarding.done")}` : i === index ? `, ${t("onboarding.current")}` : ""}
            </span>
          </li>
        ))}
      </ol>
      <section className="card p-5 sm:p-6" aria-labelledby="onboarding-step-title">
        <h2 id="onboarding-step-title" ref={headingRef} tabIndex={-1} className="font-display text-xl font-semibold outline-none">
          {t(`onboarding.steps.${step}`)}
        </h2>
        <div className="mt-4">
          {waiting && <Spinner />}
          {step === "notice" && <NoticeStep onNext={() => go("tree")} />}
          {step === "tree" && !waiting && (
            <TreeStep
              tree={tree}
              suggested={draft ? splitFullName(draft.self).surname : ""}
              onBack={() => go("notice")}
              onReady={(id) => {
                // going back must return to this tree, never to a form that makes a second one
                if (id !== treeId) navigate(stepUrl("tree", id), { replace: true });
                navigate(stepUrl("family", id));
              }}
            />
          )}
          {step === "family" && tree && (
            <FamilyStep
              key={tree.id}
              tree={tree}
              draft={draft}
              onBack={() => go("tree")}
              onContinue={() => go("invite")}
              onDone={(people, gens) => {
                clearDraft();
                setAdded(people);
                navigate(stepUrl("invite", tree.id), { state: { generations: gens } });
              }}
            />
          )}
          {step === "invite" && tree && <InviteStep tree={tree} added={added} generations={generations} onBack={() => go("family")} />}
        </div>
      </section>
    </div>
  );
}

function NoticeStep({ onNext }: { onNext: () => void }) {
  const { t } = useTranslation();
  const points = [
    { icon: Lock, key: "private" },
    { icon: EyeOff, key: "living" },
    { icon: Users, key: "claim" },
    { icon: Trash2, key: "control" },
  ] as const;
  return (
    <div className="space-y-4">
      <p className="text-base">{t("onboarding.notice.intro")}</p>
      <ul className="space-y-3">
        {points.map(({ icon: Icon, key }) => (
          <li key={key} className="flex gap-3 text-base">
            <Icon className="mt-0.5 size-5 shrink-0 text-kumkum-700" aria-hidden />
            <span>{t(`onboarding.notice.${key}`)}</span>
          </li>
        ))}
      </ul>
      <p className="hint">{t("onboarding.notice.noSale")}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <ButtonLink to="/" variant="secondary">
          {t("onboarding.later")}
        </ButtonLink>
        <Button onClick={onNext}>{t("onboarding.notice.next")}</Button>
      </div>
    </div>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <Button variant="ghost" className="mr-auto" icon={<ArrowLeft className="size-4" aria-hidden />} onClick={onClick}>
      {t("common.back")}
    </Button>
  );
}

/** Names the tree; when it has already been made, corrects its name instead of making another. */
function TreeStep({ tree, suggested, onReady, onBack }: { tree?: TreeOut; suggested: string; onReady: (treeId: string) => void; onBack: () => void }) {
  const { t } = useTranslation();
  const create = useCreateTree();
  const rename = useUpdateTree(tree?.id ?? "");
  const [name, setName] = useState(() => (tree ? tree.name : suggested ? t("landing.plant.treeTitle", { surname: suggested }) : ""));
  const [submitted, setSubmitted] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const wanted = name.trim();
    if (!wanted) focusFirstInvalid(e.currentTarget as HTMLFormElement);
    else if (!tree) create.mutate({ name: wanted }, { onSuccess: (made) => onReady(made.id) });
    else if (wanted === tree.name) onReady(tree.id);
    else rename.mutate({ name: wanted }, { onSuccess: () => onReady(tree.id) });
  };
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label={t("trees.name")} required hint={t("trees.nameHint")} error={submitted && !name.trim() ? t("common.required") : null}>
        {(p) => <TextInput {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoComplete="off" />}
      </Field>
      <p className="rounded-lg bg-parchment-deep p-3 text-sm text-ink-muted">{t("trees.privateByDefault")}</p>
      <ErrorAlert error={create.error ?? rename.error} />
      <div className="flex flex-wrap justify-end gap-2">
        <BackButton onClick={onBack} />
        <Button type="submit" loading={create.isPending || rename.isPending}>
          {t(tree ? "join.welcome.continue" : "onboarding.tree.create")}
        </Button>
      </div>
    </form>
  );
}

function RelativeFields({
  legend,
  description,
  value,
  onChange,
}: {
  legend: string;
  description?: string;
  value: RelativeDraft;
  onChange: (v: RelativeDraft) => void;
}) {
  const { t } = useTranslation();
  return (
    <Fieldset legend={legend} description={description ?? t("onboarding.family.optional")}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label={t("onboarding.family.given")}>{(p) => <TextInput {...p} value={value.given} onChange={(e) => onChange({ ...value, given: e.target.value })} />}</Field>
        <Field label={t("onboarding.family.surname")}>{(p) => <TextInput {...p} value={value.surname} onChange={(e) => onChange({ ...value, surname: e.target.value })} />}</Field>
        <Field label={t("onboarding.family.status")}>
          {(p) => (
            <Select {...p} value={value.status} onChange={(e) => onChange({ ...value, status: e.target.value as ProfileStatus })}>
              <option value="living">{t("onboarding.family.living")}</option>
              <option value="deceased">{t("onboarding.family.deceased")}</option>
              <option value="unknown">{t("onboarding.family.unknown")}</option>
            </Select>
          )}
        </Field>
      </div>
    </Fieldset>
  );
}

interface FamilyStepProps {
  tree: TreeOut;
  draft: TreeDraft | null;
  onBack: () => void;
  onContinue: () => void;
  onDone: (people: AddedRelative[], generations: number) => void;
}

/** After a refresh or Back, a family that was already saved is not asked for again. */
function FamilyStep(props: FamilyStepProps) {
  const { t } = useTranslation();
  // read once when the step opens: saving below must not turn the form into the summary half way
  const already = useQuery({
    queryKey: ["welcome-people", props.tree.id],
    queryFn: () => api.get<Page<PersonSummary>>(`/trees/${props.tree.id}/people`, { limit: 5 }),
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (already.isLoading) return <Spinner />;
  if (!already.data?.items.length) return <FamilyForm {...props} />;
  return (
    <div className="space-y-4">
      <p className="text-base">{t("join.welcome.alreadySaved")}</p>
      <ul className="flex flex-wrap gap-2">
        {already.data.items.map((p) => (
          <li key={p.id} className="rounded-lg bg-parchment-deep px-3 py-2 text-base font-medium">
            {p.display_name}
          </li>
        ))}
      </ul>
      <p className="hint">{t("join.welcome.addMoreInTree")}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <BackButton onClick={props.onBack} />
        <Button onClick={props.onContinue}>{t("join.welcome.continue")}</Button>
      </div>
    </div>
  );
}

function FamilyForm({ tree, draft, onBack, onDone }: FamilyStepProps) {
  const { t } = useTranslation();
  const me = useMe();
  const attest = useAttest();
  const qc = useQueryClient();
  const [self, setSelf] = useState(() => (draft?.self.trim() ? splitName(draft.self) : splitName(me.data?.display_name)));
  const [father, setFather] = useState<RelativeDraft>(() => fromDraft(draft?.father ?? "", self.surname, "living"));
  const [mother, setMother] = useState<RelativeDraft>(() => fromDraft(draft?.mother ?? "", "", "living"));
  const [grandfather, setGrandfather] = useState<RelativeDraft>(() => fromDraft(draft?.grandfather ?? "", self.surname, "unknown")); // never presume a death
  // Suggest the account name once it has loaded, unless the user has already typed something.
  const displayName = me.data?.display_name;
  useEffect(() => {
    if (!displayName) return;
    const guess = splitName(displayName);
    setSelf((cur) => (cur.given || cur.surname ? cur : guess));
    setFather((cur) => (cur.surname ? cur : { ...cur, surname: guess.surname }));
    setGrandfather((cur) => (cur.surname ? cur : { ...cur, surname: guess.surname }));
  }, [displayName]);
  // asked, never assumed: only "yes" records a marriage (UX audit item 3)
  const [married, setMarried] = useState<"yes" | "no" | "unsure" | null>(null);
  const askMarried = !!father.given.trim() && !!mother.given.trim();
  const [consent, setConsent] = useState(false);
  const [statement, setStatement] = useState<StatementOut | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // Remember what was already saved so a retry after a failure never creates duplicates.
  const saved = useRef<{ selfId: string | null; linked: boolean; married: boolean; parents: Record<string, AddedRelative> }>({ selfId: null, linked: false, married: false, parents: {} });

  const selfMissing = !self.given.trim();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const unanswered = askMarried && !married;
    if (selfMissing || !consent || unanswered) focusFirstInvalid(e.currentTarget as HTMLFormElement);
    if (selfMissing || !consent || unanswered || !statement) return;
    setBusy(true);
    setError(null);
    try {
      // The server refuses to add anyone until this confirmation is recorded (ADR-0011).
      await attest.mutateAsync({ treeId: tree.id, statement });
      if (!saved.current.selfId) {
        const person = await api.post<PersonOut>(`/trees/${tree.id}/people`, personBody(self.given, self.surname, "living"));
        saved.current.selfId = person.id;
      }
      const selfId = saved.current.selfId;
      // the first person added is the user: link them, so the tree opens on them and relatives get
      // their right names. If it fails, "This is me" on the profile does the same later.
      if (!saved.current.linked) {
        saved.current.linked = await api
          .post<ClaimOut>(`/trees/${tree.id}/people/${selfId}/claims`, { message: null })
          .then((c) => api.post(`/trees/${tree.id}/claims/${c.id}/approve`, { note: null }))
          .then(() => true, () => false);
      }
      for (const [key, rel, sex] of [
        ["father", father, "male"],
        ["mother", mother, "female"],
      ] as const) {
        if (!rel.given.trim() || saved.current.parents[key]) continue;
        const res = await api.post<RelativeOut>(`/trees/${tree.id}/people/${selfId}/relatives`, {
          relation: "parent",
          new_person: personBody(rel.given, rel.surname, rel.status, sex),
        });
        saved.current.parents[key] = { id: res.person.id, name: res.person.display_name, living: rel.status === "living" };
      }
      // The grandfather is the father's father, so he can only be linked once the father exists.
      const fatherId = saved.current.parents.father?.id;
      const motherId = saved.current.parents.mother?.id;
      if (askMarried && married === "yes" && fatherId && motherId && !saved.current.married) {
        await api.post<RelativeOut>(`/trees/${tree.id}/people/${fatherId}/relatives`, { relation: "spouse", existing_person_id: motherId, relationship_type: "spouse" });
        saved.current.married = true;
      }
      if (fatherId && grandfather.given.trim() && !saved.current.parents.grandfather) {
        const res = await api.post<RelativeOut>(`/trees/${tree.id}/people/${fatherId}/relatives`, {
          relation: "parent",
          new_person: personBody(grandfather.given, grandfather.surname, grandfather.status, "male"),
        });
        saved.current.parents.grandfather = { id: res.person.id, name: res.person.display_name, living: grandfather.status === "living" };
      }
      await qc.invalidateQueries({ queryKey: treeKeys.detail(tree.id) });
      const { parents } = saved.current;
      onDone(Object.values(parents), parents.grandfather ? 3 : fatherId || motherId ? 2 : 1);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
      <p className="text-base text-ink-muted">{t("onboarding.family.intro")}</p>
      {draft && <p className="rounded-lg bg-leaf-50 p-3 text-base text-leaf-700">{t("onboarding.family.fromLanding")}</p>}
      <Fieldset legend={t("onboarding.family.you")}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t("onboarding.family.given")} required error={submitted && selfMissing ? t("common.required") : null}>
            {(p) => <TextInput {...p} value={self.given} onChange={(e) => setSelf({ ...self, given: e.target.value })} autoComplete="given-name" />}
          </Field>
          <Field label={t("onboarding.family.surname")}>
            {(p) => <TextInput {...p} value={self.surname} onChange={(e) => setSelf({ ...self, surname: e.target.value })} autoComplete="family-name" />}
          </Field>
        </div>
      </Fieldset>
      <StatementCheckbox
        kind="family_data"
        checked={consent}
        onChange={setConsent}
        onStatement={setStatement}
        error={submitted && !consent ? t("onboarding.consent.required") : null}
      />
      <p className="hint">{t("onboarding.consent.why")}</p>
      <RelativeFields legend={t("onboarding.family.father")} value={father} onChange={setFather} />
      <RelativeFields legend={t("onboarding.family.mother")} value={mother} onChange={setMother} />
      {askMarried && (
        <div className="rounded-xl border border-haldi-300 bg-haldi-100 p-4">
          <ChoiceCards
            legend={t("join.married.question", { a: father.given.trim(), b: mother.given.trim() })}
            hint={t("join.married.hint")}
            error={submitted && !married ? t("join.married.required") : null}
            value={married}
            onChange={setMarried}
            options={[
              { value: "yes", label: t("join.married.yes") },
              { value: "no", label: t("join.married.no") },
              { value: "unsure", label: t("join.married.unsure") },
            ]}
          />
        </div>
      )}
      <RelativeFields
        legend={t("onboarding.family.grandfather")}
        description={t("onboarding.family.grandfatherHint")}
        value={grandfather}
        onChange={setGrandfather}
      />
      <ErrorAlert error={error} />
      <div className="flex flex-wrap justify-end gap-2">
        <BackButton onClick={onBack} />
        <ButtonLink to={`/t/${tree.id}`} variant="secondary">
          {t("onboarding.family.skip")}
        </ButtonLink>
        <Button type="submit" loading={busy} icon={<Check className="size-4" aria-hidden />}>
          {t("onboarding.family.save")}
        </Button>
      </div>
    </form>
  );
}

function InviteStep({ tree, added, generations, onBack }: { tree: TreeOut; added: AddedRelative[]; generations: number; onBack: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // after a refresh the people just added are asked of the server again
  const notJoined = useNotJoined(tree.id, added.length === 0);
  const living = added.length ? added.filter((p) => p.living) : (notJoined.data ?? []).map(({ person }) => ({ id: person.id, name: person.display_name }));
  return (
    <div className="space-y-4">
      {generations > 1 && <FamilyMoment title={t(generations > 2 ? "join.moment.three" : "join.moment.two")}>{t("join.moment.body", { tree: tree.name })}</FamilyMoment>}
      <p className="text-base">{t("onboarding.invite.intro")}</p>
      <p className="flex items-start gap-2 rounded-lg bg-leaf-50 p-3 text-base text-leaf-700">
        <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
        {t("onboarding.invite.safety")}
      </p>
      {notJoined.isLoading ? (
        <Spinner />
      ) : living.length === 0 ? (
        <p className="text-base text-ink-muted">{t("onboarding.invite.none")}</p>
      ) : (
        <ul className="space-y-4">
          {living.map((p) => (
            <li key={p.id} className="rounded-lg border border-stone-200 p-3">
              <p className="mb-2 font-medium">{p.name}</p>
              <ClaimInviteShare treeId={tree.id} personId={p.id} personName={p.name} canOfferContributor />
            </li>
          ))}
        </ul>
      )}
      {/* one switch for every birthday and barsi, offered once (UX audit C9) */}
      <div className="rounded-xl border border-haldi-300 bg-haldi-100 p-4">
        <AllRemindersSwitch treeId={tree.id} compact />
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <BackButton onClick={onBack} />
        <Button onClick={() => navigate(`/t/${tree.id}`)}>{t("onboarding.invite.finish")}</Button>
      </div>
    </div>
  );
}
