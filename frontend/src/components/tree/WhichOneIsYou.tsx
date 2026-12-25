import { useState } from "react";
import { useTranslation } from "react-i18next";
import { UserRoundSearch, X } from "lucide-react";
import type { PersonSummary } from "../../api/types";
import { useMe } from "../../api/hooks/auth";
import { useRequestClaim } from "../../api/hooks/heritage";
import { usePerson } from "../../api/hooks/people";
import { useClaims } from "../../api/hooks/trees";
import { Perm } from "../../lib/permissions";
import { useTreeCtx } from "../../lib/tree-context";
import { PersonAvatar } from "../person/PersonAvatar";
import { PersonIdentity } from "../person/PersonIdentity";
import { PersonPicker } from "../pickers";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { ErrorAlert, Spinner } from "../ui/feedback";
import { Field, TextArea } from "../ui/form";
import { lifeLine } from "./FamilyCards";

const key = (treeId: string, userId: string) => `vsh-which-one:${treeId}:${userId}`;
const wasAnswered = (k: string) => {
  try {
    return localStorage.getItem(k) === "later";
  } catch {
    return false;
  }
};

/**
 * "Which one is you?" (audit item 29): asked once, while nobody in the tree is linked to the reader.
 * It uses the same request as "This is me" on a person's page, with the same rules: an admin links
 * themselves at once, anybody else asks the admins. Needs only the tree context.
 */
export function WhichOneIsYou() {
  const { t } = useTranslation();
  const { treeId, tree } = useTreeCtx();
  const me = useMe();
  const claims = useClaims(treeId);
  const [later, setLater] = useState(false);
  const [open, setOpen] = useState(false);
  const userId = me.data?.id;
  if (open) return <Choose onClose={() => setOpen(false)} />;
  if (tree.my_linked_person_id || !userId || claims.isError || later || wasAnswered(key(treeId, userId))) return null;
  if (claims.data?.some((c) => c.user_id === userId && c.kind !== "removal" && c.status === "requested")) return null;
  const dismiss = () => {
    setLater(true);
    try {
      localStorage.setItem(key(treeId, userId), "later");
    } catch {
      /* Without storage the question comes back next time. */
    }
  };
  // its place is kept from the start, unseen until the claims are known: nothing below is pushed down
  return (
    <section aria-label={t("chart.who.title")} data-which-one={claims.data ? "" : undefined} className={`${claims.data ? "" : "invisible"} no-print flex items-center gap-3 rounded-xl border border-haldi-500/40 bg-haldi-100 py-1.5 pr-1.5 pl-3`}>
      <UserRoundSearch className="hidden size-6 shrink-0 text-haldi-700 sm:block" aria-hidden />
      <p className="min-w-0 flex-1 text-base leading-snug font-semibold">
        {t("chart.who.title")}
        <span className="hidden font-normal sm:inline"> {t("chart.who.why")}</span>
      </p>
      <Button className="shrink-0" onClick={() => setOpen(true)}>
        {t("chart.who.find")}
      </Button>
      <button type="button" onClick={dismiss} aria-label={t("chart.who.later")} title={t("chart.who.later")} className="grid size-11 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-white/60">
        <X className="size-5" aria-hidden />
      </button>
    </section>
  );
}

function Choose({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { treeId, can } = useTreeCtx();
  const [picked, setPicked] = useState<PersonSummary | null>(null);
  const [message, setMessage] = useState("");
  const direct = can(Perm.TREE_MANAGE);
  const person = usePerson(treeId, picked?.id);
  const claim = useRequestClaim(treeId, picked?.id ?? "", direct);
  // the same rules as on the person's own page; the server has the last word
  const problem = !person.data ? null : person.data.claimed_by_user_id ? "chart.who.taken" : person.data.profile_status !== "living" ? "chart.who.notLiving" : null;
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("chart.who.title")}
      description={claim.isSuccess ? undefined : t("chart.who.why")}
      footer={
        claim.isSuccess ? (
          <Button onClick={onClose}>{t("common.close")}</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button disabled={!person.data || !!problem} loading={claim.isPending} onClick={() => claim.mutate(message)}>
              {t("claim.button")}
            </Button>
          </>
        )
      }
    >
      {claim.isSuccess ? (
        <p role="status">{t(direct ? "claim.linked" : "claim.submitted")}</p>
      ) : (
        <div className="space-y-4">
          <PersonPicker treeId={treeId} label={t("chart.who.name")} value={picked} onChange={(p) => { setPicked(p); claim.reset(); }} />
          {picked && !person.data && !person.error && <Spinner />}
          {picked && person.data && (
            <div className="flex items-center gap-3">
              <PersonAvatar name={picked.display_name} photoId={picked.portrait_document_id} size="lg" />
              <p className="min-w-0 [overflow-wrap:anywhere]">
                <span className="block font-semibold">{picked.display_name}</span>
                <span className="block text-sm text-ink-muted">{lifeLine(picked, t)}</span>
                <PersonIdentity person={picked} className="block text-sm text-ink-muted" />
              </p>
            </div>
          )}
          {problem && <p role="alert">{t(problem)}</p>}
          {person.data && !problem && !direct && (
            <Field label={t("claim.message")} hint={t("claim.messageHint")}>
              {(f) => <TextArea {...f} value={message} onChange={(e) => setMessage(e.target.value)} />}
            </Field>
          )}
          {!picked && <p className="text-sm text-ink-muted">{t("chart.who.missing")}</p>}
          <ErrorAlert error={person.error ?? claim.error} />
        </div>
      )}
    </Dialog>
  );
}
