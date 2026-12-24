import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, Clock, MessageCircleQuestion } from "lucide-react";
import { useAskAgain, useDecideAnswer, useQuestions, useRevokeQuestion } from "../../api/hooks/questions";
import type { QuestionCreated, QuestionOut } from "../../api/types";
import { formatDate } from "../../lib/dates";
import { useTreeCtx } from "../../lib/tree-context";
import { Button } from "../ui/Button";
import { ConfirmDialog, Dialog } from "../ui/Dialog";
import { EmptyState, ErrorAlert, LiveRegion, Spinner } from "../ui/feedback";
import { ShareQuestion } from "./ShareQuestion";
import { questionText } from "./wording";

const BIG = "min-h-12 text-base! whitespace-normal!";

/** Questions sent to relatives: read an answer, add it to the profile, set it aside, or ask again. */
export function QuestionInbox({ personId }: { personId?: string }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const questions = useQuestions(treeId, personId);
  const decide = useDecideAnswer(treeId);
  const again = useAskAgain(treeId);
  const revoke = useRevokeQuestion(treeId);
  const [resent, setResent] = useState<QuestionCreated | null>(null);
  const [dismissing, setDismissing] = useState<QuestionOut | null>(null);
  const [done, setDone] = useState("");

  if (questions.isLoading) return <Spinner />;
  const all = questions.data ?? [];
  const groups = [
    { key: "answered", items: all.filter((q) => q.state === "answered") },
    { key: "waiting", items: all.filter((q) => q.state === "open" || q.state === "expired") },
    { key: "finished", items: all.filter((q) => ["accepted", "dismissed", "revoked"].includes(q.state)) },
  ] as const;
  const busy = decide.isPending || again.isPending || revoke.isPending;

  const accept = (q: QuestionOut) =>
    decide.mutate({ id: q.id, accept: true }, { onSuccess: (r) => setDone(t(`askRelative.outcome.${r.outcome ?? "fact"}`, { name: r.person.display_name })) });
  const askAgain = (q: QuestionOut) => again.mutate(q.id, { onSuccess: setResent });

  return (
    <div className="space-y-6">
      <ErrorAlert error={questions.error ?? decide.error ?? again.error ?? revoke.error} />
      {done && (
        <p className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-base text-emerald-900">
          <Check className="size-5 shrink-0" aria-hidden />
          {done}
        </p>
      )}
      <LiveRegion message={done} />
      {questions.data && all.length === 0 && (
        <EmptyState icon={<MessageCircleQuestion className="size-8" aria-hidden />} title={t("askRelative.inbox.emptyTitle")}>
          <span className="text-base">{t("askRelative.inbox.emptyBody")}</span>
        </EmptyState>
      )}
      {groups.map(
        (g) =>
          g.items.length > 0 && (
            <section key={g.key}>
              <h3 className="font-display text-lg font-semibold">{t(`askRelative.inbox.${g.key}`)}</h3>
              <ul className="mt-2 space-y-3">
                {g.items.map((q) => (
                  <li key={q.id} className="card p-4">
                    <QuestionRow q={q} showPerson={!personId} />
                    <div className="mt-3 grid gap-2 sm:flex sm:flex-wrap">
                      {q.state === "answered" && !q.dont_know && q.can_decide && (
                        <Button className={BIG} disabled={busy} onClick={() => accept(q)}>
                          {t("askRelative.inbox.accept")}
                        </Button>
                      )}
                      {q.state === "answered" && (
                        <Button variant="secondary" className={BIG} disabled={busy} onClick={() => (q.dont_know ? decide.mutate({ id: q.id, accept: false }) : setDismissing(q))}>
                          {t("askRelative.inbox.dismiss")}
                        </Button>
                      )}
                      {q.state !== "accepted" && (q.state !== "answered" || q.dont_know) && (
                        <Button variant="secondary" className={BIG} disabled={busy} onClick={() => askAgain(q)}>
                          {t(q.dont_know ? "askRelative.inbox.askSomeoneElse" : "askRelative.inbox.askAgain")}
                        </Button>
                      )}
                      {q.state === "open" && (
                        <Button variant="ghost" className={BIG} disabled={busy} onClick={() => revoke.mutate(q.id)}>
                          {t("askRelative.inbox.cancel")}
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}
      <Dialog open={!!resent} onClose={() => setResent(null)} title={t("askRelative.share.title")}>
        {resent && <ShareQuestion question={resent} />}
      </Dialog>
      <ConfirmDialog
        open={!!dismissing}
        onClose={() => setDismissing(null)}
        title={t("askRelative.inbox.dismissTitle")}
        body={<span className="text-base">{t("askRelative.inbox.dismissBody")}</span>}
        confirmLabel={t("askRelative.inbox.dismiss")}
        danger
        onConfirm={() => {
          if (dismissing) decide.mutate({ id: dismissing.id, accept: false });
          setDismissing(null);
        }}
      />
    </div>
  );
}

function QuestionRow({ q, showPerson }: { q: QuestionOut; showPerson: boolean }) {
  const { t, i18n } = useTranslation();
  const { treeId } = useTreeCtx();
  const day = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { day: "numeric", month: "long" });
  const by = q.answered_by_name ?? q.recipient_label ?? t("askRelative.inbox.relative");
  // the family reads the person's name here, so "you" is only for the one who was asked
  const label = q.subject_label ?? q.person.display_name;
  return (
    <>
      <p className="font-display text-lg leading-snug font-semibold break-words">{questionText(t, { ...q, about_recipient: false, subject_label: label })}</p>
      {showPerson && label !== q.person.display_name && (
        <Link to={`/t/${treeId}/people/${q.person.id}`} className="inline-flex min-h-11 items-center text-base text-kumkum-800 underline">
          {q.person.display_name}
        </Link>
      )}
      {q.state === "answered" &&
        (q.dont_know ? (
          <p className="mt-2 text-base">{t("askRelative.inbox.dontKnow", { name: by })}</p>
        ) : q.answer_withheld ? (
          <p className="mt-2 text-base">{t("askRelative.inbox.withheld")}</p>
        ) : (
          <figure className="mt-2 rounded-lg bg-parchment p-3">
            <blockquote className="text-lg break-words whitespace-pre-line">
              {q.answer_date && <span className="block font-semibold">{formatDate(q.answer_date, t, i18n.language)}</span>}
              {q.answer_text}
            </blockquote>
            <figcaption className="mt-1 text-base text-ink-muted">
              {t("askRelative.inbox.answeredBy", { name: by, date: q.answered_at ? day(q.answered_at) : "" })}
            </figcaption>
          </figure>
        ))}
      {q.state === "open" && (
        <p className="mt-1 flex items-center gap-1.5 text-base text-ink-muted">
          <Clock className="size-4 shrink-0" aria-hidden />
          {t("askRelative.inbox.waitingFor", { name: by, date: day(q.expires_at) })}
        </p>
      )}
      {q.state === "expired" && <p className="mt-1 text-base text-ink-muted">{t("askRelative.inbox.expired")}</p>}
      {q.state === "accepted" && <p className="mt-1 text-base text-ink-muted">{t(`askRelative.outcome.${q.outcome ?? "fact"}`, { name: q.person.display_name })}</p>}
      {(q.state === "dismissed" || q.state === "revoked") && <p className="mt-1 text-base text-ink-muted">{t(`askRelative.inbox.${q.state}`)}</p>}
    </>
  );
}
