import { formatDate, formatDay, formatMoment } from "../../lib/dates";
import { useId, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Check, Diff, Undo2 } from "lucide-react";
import type { PersonOut, PersonSummary } from "../../api/types";
import { usePerson } from "../../api/hooks/people";
import { useMerge, useMergePreview, useMerges, useRevertMerge } from "../../api/hooks/property";
import { useTreeCtx } from "../../lib/tree-context";
import { Perm } from "../../lib/permissions";
import { PersonIdentity } from "../../components/person/PersonIdentity";
import { nameText } from "../../lib/names";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { ErrorAlert, Spinner } from "../../components/ui/feedback";
import { Field, TextInput } from "../../components/ui/form";

const FACTS = ["names", "born", "birthPlace", "died", "sex"] as const;
type Fact = (typeof FACTS)[number];
const FACT_LABEL: Record<Fact, string> = { names: "names.title", born: "person.birthDate", birthPlace: "person.birthPlace", died: "person.deathDate", sex: "person.sexAtBirth" };

function factText(p: PersonOut, f: Fact, t: TFunction, lang: string): string {
  switch (f) {
    case "names":
      return (p.names ?? []).map((n) => nameText(n)).join("; ");
    case "born":
      return p.birth?.date ? formatDate(p.birth.date, t, lang) : "";
    case "birthPlace":
      return p.birth?.place_as_recorded ?? p.birth?.place_name ?? "";
    case "died":
      return p.death?.date ? formatDate(p.death.date, t, lang) : "";
    case "sex":
      return p.sex_at_birth ? t(`enum.sex.${p.sex_at_birth}`) : "";
  }
}

/** One of the two entries: the whole card is the choice; what differs is marked in words (audit item 49). */
function Side({ p, name, facts, differs, chosen, onChoose }: { p: PersonSummary; name: string; facts?: Record<Fact, string>; differs: ReadonlySet<Fact>; chosen: boolean; onChoose: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <label
      className={`flex cursor-pointer flex-col rounded-xl border-2 p-3 text-base transition-colors focus-within:ring-2 focus-within:ring-kumkum-700 focus-within:ring-offset-2 ${chosen ? "border-kumkum-700 bg-kumkum-50" : "border-stone-300 bg-white hover:border-stone-500"}`}
    >
      <span className="flex items-start gap-3">
        <input type="radio" name={name} className="mt-1 size-5 shrink-0 accent-kumkum-700" checked={chosen} onChange={onChoose} aria-labelledby={`${id}-name ${id}-say`} aria-describedby={`${id}-facts`} />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <span id={`${id}-name`} className="block font-display text-lg font-semibold">
            {p.display_name}
          </span>
          <PersonIdentity person={p} className="block text-sm text-ink-muted" />
          <span id={`${id}-say`} className={`mt-1 inline-flex items-center gap-1 text-sm font-semibold ${chosen ? "text-kumkum-800" : "text-ink-muted"}`}>
            {chosen && <Check className="size-4" aria-hidden />}
            {t(chosen ? "merge.keeps" : "merge.mergedInto")}
          </span>
        </span>
      </span>
      {facts ? (
        <dl id={`${id}-facts`} className="mt-3 space-y-1">
          {FACTS.map((f) => (
            <div key={f} className={`rounded-lg px-2 py-1 ${differs.has(f) ? "border border-haldi-300 bg-haldi-100" : ""}`}>
              <dt className="flex flex-wrap items-center justify-between gap-x-2 text-sm text-ink-muted">
                {t(FACT_LABEL[f])}
                {differs.has(f) && (
                  <span className="inline-flex items-center gap-1 font-semibold text-ink">
                    <Diff className="size-4" aria-hidden />
                    {t("ppl.merge.differs")}
                  </span>
                )}
              </dt>
              <dd className={`[overflow-wrap:anywhere] ${differs.has(f) ? "font-semibold" : ""}`}>{facts[f] || <span className="font-normal text-ink-muted">{t("person.notRecorded")}</span>}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <Spinner />
      )}
    </label>
  );
}

/** Side-by-side comparison and privileged, reversible merge (admins only; the server re-checks). */
export function MergeDialog({ a, b, onClose }: { a: PersonSummary; b: PersonSummary; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { treeId } = useTreeCtx();
  const group = useId();
  const personA = usePerson(treeId, a.id);
  const personB = usePerson(treeId, b.id);
  const factsOf = (p: PersonOut | undefined) => p && (Object.fromEntries(FACTS.map((f) => [f, factText(p, f, t, i18n.language)])) as Record<Fact, string>);
  const factsA = factsOf(personA.data);
  const factsB = factsOf(personB.data);
  const differs = new Set(factsA && factsB ? FACTS.filter((f) => factsA[f] !== factsB[f]) : []);
  const [survivor, setSurvivor] = useState<"a" | "b">("a");
  const [reason, setReason] = useState("");
  const keep = survivor === "a" ? a : b;
  const drop = survivor === "a" ? b : a;
  const preview = useMergePreview(treeId, keep.id, drop.id);
  const merge = useMerge(treeId);
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={t("merge.title")}
      description={t("merge.description")}
      footer={
        merge.isSuccess ? (
          <Button onClick={onClose}>{t("common.close")}</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button variant="danger" loading={merge.isPending} disabled={!preview.data} onClick={() => merge.mutate({ survivor_id: keep.id, merged_id: drop.id, reason: reason.trim() || null })}>
              {t("merge.confirm")}
            </Button>
          </>
        )
      }
    >
      {merge.isSuccess ? (
        <p role="status" className="text-sm">
          {t("merge.done", { name: keep.display_name })}
        </p>
      ) : (
        <div className="space-y-3">
          <fieldset>
            <legend className="label">{t("merge.whichKeeps")}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Side p={a} name={group} facts={factsA} differs={differs} chosen={survivor === "a"} onChoose={() => setSurvivor("a")} />
              <Side p={b} name={group} facts={factsB} differs={differs} chosen={survivor === "b"} onChoose={() => setSurvivor("b")} />
            </div>
          </fieldset>
          {factsA && factsB && <p className="text-base">{differs.size ? t("ppl.merge.differences", { count: differs.size }) : t("ppl.merge.same")}</p>}
          {preview.isLoading && <Spinner />}
          <ErrorAlert error={preview.error || personA.error || personB.error} />
          {preview.data && (
            <div className="rounded-lg bg-parchment p-3 text-base">
              <p className="font-semibold">{t("merge.whatMoves")}</p>
              <ul className="list-inside list-disc">
                {Object.entries(preview.data.references_to_move).map(([k, v]) => (
                  <li key={k}>{t("merge.refs", { count: v, kind: t(`merge.table.${k}`, { defaultValue: k.replace(/_/g, " ") }) })}</li>
                ))}
                <li>{t("merge.relsMoved", { count: preview.data.relationships_to_move })}</li>
                {preview.data.relationships_between_them_removed > 0 && <li>{t("merge.relsRemoved", { count: preview.data.relationships_between_them_removed })}</li>}
              </ul>
              {preview.data.warnings.map((w) => (
                <p key={w} className="mt-1 flex items-center gap-1 text-haldi-700">
                  <AlertTriangle className="size-4" aria-hidden /> {w}
                </p>
              ))}
              <p className="mt-2 text-sm text-ink-muted">{t("merge.reversible")}</p>
            </div>
          )}
          <Field label={t("merge.reason")}>{(p) => <TextInput {...p} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          <ErrorAlert error={merge.error} />
        </div>
      )}
    </Dialog>
  );
}

export function MergeHistory() {
  const { t, i18n } = useTranslation();
  const { treeId, can } = useTreeCtx();
  const admin = can(Perm.TREE_MANAGE);
  const merges = useMerges(treeId, admin);
  const revert = useRevertMerge(treeId);
  if (!admin) return null;
  return (
    <section className="card mt-6 p-4" aria-labelledby="merge-hist">
      <h2 id="merge-hist" className="font-display text-lg font-semibold">
        {t("merge.history")}
      </h2>
      {merges.isLoading && <Spinner />}
      <ErrorAlert error={merges.error || revert.error} />
      {merges.data?.length === 0 && <p className="text-sm text-ink-muted">{t("merge.noHistory")}</p>}
      <ul className="divide-y divide-stone-100 text-base">
        {merges.data?.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              {t("ppl.merge.joined")} <MergeName id={m.survivor_id} />
              <span className="block text-sm text-ink-muted">
                {formatMoment(m.created_at, i18n.language)} · {t("merge.changes", { count: m.change_count })}
                {m.reason ? ` · “${m.reason}”` : ""}
              </span>
            </span>
            {m.reverted_at ? (
              <span className="text-sm text-ink-muted">{t("merge.reverted", { date: formatDay(m.reverted_at, i18n.language) })}</span>
            ) : (
              <Button size="sm" variant="secondary" icon={<Undo2 className="size-4" aria-hidden />} loading={revert.isPending && revert.variables === m.id} onClick={() => revert.mutate(m.id)}>
                {t("merge.undo")}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function MergeName({ id }: { id: string }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const p = usePerson(treeId, id);
  return <span className="font-medium">{p.data?.display_name ?? t("person.privatePerson")}</span>;
}
