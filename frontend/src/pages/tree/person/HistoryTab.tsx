import { formatMoment } from "../../../lib/dates";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { EyeOff, History, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import type { PersonOut, RevisionOut } from "../../../api/types";
import { useHistory, useRevert } from "../../../api/hooks/review";
import { useTreeCtx } from "../../../lib/tree-context";
import { Button } from "../../../components/ui/Button";
import { EmptyState, ErrorAlert, Spinner } from "../../../components/ui/feedback";
import { PersonLink } from "../../../components/person/badges";
import { historyValue, isTechnical } from "../../../lib/history";
import { sentence } from "../../../lib/sentence";
import { useMe } from "../../../api/hooks/auth";

/**
 * Every change to this person's facts, newest first (ADR-0021 §3). Fields the reader may not see
 * are listed as changed without their values. Revert creates a new change, never rewrites history.
 */
export function HistoryTab({ person }: { person: PersonOut }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const me = useMe();
  const q = useHistory(treeId, person.id);
  const revert = useRevert(treeId);
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorAlert error={q.error} />;
  const items = q.data?.items ?? [];
  if (!items.length) return <EmptyState icon={<History className="size-10" aria-hidden />} title={t("review.historyEmpty")} />;
  return (
    <div className="space-y-3">
      {revert.data && (
        <p role="status" className="rounded-md bg-leaf-50 p-2 text-sm">
          {revert.data.outcome === "applied" ? t("review.reverted") : t("review.revertProposed")}
          {revert.data.proposal_id && (
            <Link to={`/t/${treeId}/review/${revert.data.proposal_id}`} className="ml-1 text-kumkum-800 underline">
              {t("review.openProposal")}
            </Link>
          )}
        </p>
      )}
      <ErrorAlert error={revert.error} />
      <ol className="space-y-2">
        {items.map((r) => (
          <HistoryRow key={r.id} revision={r} name={person.display_name} mine={!!me.data && r.actor?.id === me.data.id}>
            {r.revertible && person.can_edit && (
              <Button variant="ghost" icon={<RotateCcw className="size-4" aria-hidden />} loading={revert.isPending && revert.variables === r.id} onClick={() => revert.mutate(r.id)}>
                {t("review.revert")}
              </Button>
            )}
          </HistoryRow>
        ))}
      </ol>
    </div>
  );
}

/** "Asha added Ramesh as a parent of Sita": who did what to whom, in the reader's language (audit item 50). */
function HistoryRow({ revision: r, name, mine, children }: { revision: RevisionOut; name: string; mine: boolean; children?: ReactNode }) {
  const { t, i18n } = useTranslation();
  const { treeId } = useTreeCtx();
  const lang = i18n.language;
  const who = mine ? t("audit.who.you") : r.actor?.display_name ? t("audit.who.other", { name: r.actor.display_name }) : t("audit.who.system");
  const relative = r.relative ? <PersonLink treeId={treeId} person={r.relative} /> : <span>{t("ppl.hist.someone")}</span>;
  const key =
    r.record_type === "relationship"
      ? r.op === "update" || !r.relative_is
        ? `ppl.hist.relationship.${r.op}`
        : `ppl.hist.${r.relative_is}.${r.op}`
      : `ppl.hist.${r.record_type}.${r.op}`;
  const said = sentence(t, key, { who: <strong className="font-semibold">{who}</strong>, relative }, { name, event: r.event_type ? t(`enum.eventType.${r.event_type}`) : t("ppl.hist.anEvent") });
  const plain = r.changes.filter((c) => c.hidden || !isTechnical(c.field, c.after ?? c.before));
  const codes = r.changes.filter((c) => !c.hidden && isTechnical(c.field, c.after ?? c.before));
  const label = (field: string) => t(`ppl.field.${field}`, { defaultValue: t("ppl.field.other") });
  return (
    <li className="card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-base [overflow-wrap:anywhere]">{said}</p>
          <p className="text-sm text-ink-muted">
            <time dateTime={r.created_at}>{formatMoment(r.created_at, lang)}</time>
            {r.reviewer && ` · ${t("review.reviewedBy", { name: r.reviewer.display_name ?? "" })}`}
          </p>
        </div>
        {children}
      </div>
      {r.op === "update" && plain.length > 0 && (
        <ul className="mt-2 space-y-1 text-base">
          {plain.map((c) => (
            <li key={c.field} className="[overflow-wrap:anywhere]">
              <span className="text-ink-muted">{label(c.field)}:</span>{" "}
              {c.hidden ? (
                <span className="text-ink-muted">
                  <EyeOff className="mr-1 inline size-4" aria-hidden />
                  {t("review.hiddenField")}
                </span>
              ) : (
                <>
                  <del className="text-red-800">{historyValue(t, lang, r.record_type, c.field, c.before)}</del>
                  <span aria-hidden> → </span>
                  <span className="sr-only"> {t("ppl.hist.became")} </span>
                  <ins className="font-medium text-leaf-700 no-underline">{historyValue(t, lang, r.record_type, c.field, c.after)}</ins>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <details className="text-sm text-ink-muted">
        <summary className="inline-flex min-h-11 cursor-pointer items-center underline">{t("audit.record")}</summary>
        <p className="font-mono break-all">
          {r.op} {r.record_type} {r.record_id} · {r.revision}
        </p>
        {codes.map((c) => (
          <p key={c.field} className="font-mono break-all">
            {c.field}: {JSON.stringify(c.before)} → {JSON.stringify(c.after)}
          </p>
        ))}
      </details>
    </li>
  );
}
