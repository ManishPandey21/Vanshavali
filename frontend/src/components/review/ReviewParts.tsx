import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { duplicateReason } from "../../lib/duplicates";
import { Link } from "react-router-dom";
import { Bell, Flag, ShieldCheck, Users } from "lucide-react";
import type { DuplicateCheckIn, NotificationOut, ProposalItemIn, ReviewState, ReviewTarget } from "../../api/types";
import type { PersonDraft } from "../person/PersonForm";
import { useCreateChallenge, useCreateProposal, useDuplicateCheck, useMarkNotificationsRead, useNotifications } from "../../api/hooks/review";
import { reviewBus } from "../../lib/reviewBus";
import { useDebounced } from "../../lib/useDebounced";
import { Badge } from "../ui/Badge";
import { Button, ButtonLink } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { ErrorAlert } from "../ui/feedback";
import { Field, TextArea } from "../ui/form";

/** "given_name" -> "Given name": a readable label for a changed field (translated when known). */
export function useFieldLabel() {
  const { t } = useTranslation();
  return (field: string) => {
    const human = field.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
    return t(`review.field.${field}`, { defaultValue: human });
  };
}

/** A value as the family would read it: dates as day/month/year, lists joined, objects summarised. */
export function formatValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "✓" : "✗";
  if (Array.isArray(v)) return v.map(formatValue).join(", ");
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("year" in o || "original_text" in o) {
      const parts = [o.day, o.month, o.year].filter((x) => x !== null && x !== undefined);
      return parts.length ? parts.join("/") : String(o.original_text ?? "—");
    }
    return Object.entries(o)
      .filter(([, x]) => x !== null && x !== undefined)
      .map(([k, x]) => `${k}: ${formatValue(x)}`)
      .join("; ");
  }
  return String(v);
}

/** Family review state of a fact (ADR-0021 §6). Nothing is shown for unreviewed facts. */
export function ReviewBadge({ state }: { state?: ReviewState | null }) {
  const { t } = useTranslation();
  if (state === "family_reviewed")
    return (
      <Badge tone="green" icon={<ShieldCheck className="size-3" aria-hidden />}>
        {t("review.state.family_reviewed")}
      </Badge>
    );
  if (state === "contested")
    return (
      <Badge tone="red" icon={<Flag className="size-3" aria-hidden />}>
        {t("review.state.contested")}
      </Badge>
    );
  return null;
}

/** Any member who can see a fact may suggest a correction (a challenge); it marks nothing until a reviewer agrees. */
export function ChallengeButton({ treeId, targetType, targetId, label }: { treeId: string; targetType: ReviewTarget; targetId: string; label: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="grid size-11 place-items-center rounded-lg text-ink-muted hover:bg-parchment-deep" onClick={() => setOpen(true)} aria-label={t("review.challengeLabel", { what: label })} title={t("review.challengeTitle")}>
        <Flag className="size-5" aria-hidden />
      </button>
      {open && <ChallengeDialog treeId={treeId} targetType={targetType} targetId={targetId} label={label} onClose={() => setOpen(false)} />}
    </>
  );
}

export function ChallengeDialog({ treeId, targetType, targetId, label, onClose }: { treeId: string; targetType: ReviewTarget; targetId: string; label: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState("");
  const [done, setDone] = useState(false);
  const create = useCreateChallenge(treeId);
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("review.challengeTitle")}
      description={t("review.challengeHint")}
      footer={
        done ? (
          <Button onClick={onClose}>{t("common.close")}</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button
              loading={create.isPending}
              disabled={reason.trim().length < 3}
              onClick={() => create.mutate({ target_type: targetType, target_id: targetId, rationale: reason.trim() }, { onSuccess: () => setDone(true) })}
            >
              {t("review.sendChallenge")}
            </Button>
          </>
        )
      }
    >
      {done ? (
        <p role="status">{t("review.challengeSent")}</p>
      ) : (
        <div className="space-y-3">
          <p className="text-base font-medium">{label}</p>
          <Field label={t("review.challengeReason")} hint={t("review.challengeExample")} required>
            {(p) => <TextArea {...p} rows={4} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} />}
          </Field>
          <ErrorAlert error={create.error} />
        </div>
      )}
    </Dialog>
  );
}

/**
 * Offers a change the server refused with review_required as a proposed change (ADR-0021 §1).
 * Mounted once in the tree layout; the edit hooks hand it the attempted change.
 */
export function ProposeChangeHost({ treeId }: { treeId: string }) {
  const { t } = useTranslation();
  const fieldLabel = useFieldLabel();
  const [item, setItem] = useState<ProposalItemIn | null>(null);
  const [rationale, setRationale] = useState("");
  const [sentId, setSentId] = useState<string | null>(null);
  const create = useCreateProposal(treeId);
  useEffect(
    () =>
      reviewBus.subscribe((next) => {
        setItem(next);
        setRationale("");
        setSentId(null);
        create.reset();
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  if (!item) return null;
  const fields = Object.keys(item.patch ?? {});
  return (
    <Dialog
      open
      onClose={() => setItem(null)}
      title={t("review.proposeTitle")}
      description={t("review.proposeHint")}
      footer={
        sentId ? (
          <>
            <Button variant="secondary" onClick={() => setItem(null)}>
              {t("common.close")}
            </Button>
            <ButtonLink to={`/t/${treeId}/review/${sentId}`} onClick={() => setItem(null)}>
              {t("review.openProposal")}
            </ButtonLink>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={() => setItem(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              loading={create.isPending}
              disabled={!rationale.trim()}
              onClick={() => create.mutate({ rationale: rationale.trim(), items: [item], submit: true }, { onSuccess: (p) => setSentId(p.id) })}
            >
              {t("review.sendForReview")}
            </Button>
          </>
        )
      }
    >
      {sentId ? (
        <p role="status">{t("review.sent")}</p>
      ) : (
        <div className="space-y-3">
          <p className="text-sm">
            {t(`review.op.${item.op}`)} · {t(`review.target.${item.target_type}`)}
          </p>
          {fields.length > 0 && (
            <ul className="rounded-md bg-parchment p-2 text-sm">
              {fields.map((f) => (
                <li key={f}>
                  <span className="text-ink-muted">{fieldLabel(f)}:</span> {formatValue((item.patch as Record<string, unknown>)[f])}
                </li>
              ))}
            </ul>
          )}
          <Field label={t("review.rationale")} hint={t("review.rationaleHint")} required>
            {(p) => <TextArea {...p} rows={3} value={rationale} onChange={(e) => setRationale(e.target.value)} maxLength={2000} />}
          </Field>
          <ErrorAlert error={create.error} />
        </div>
      )}
    </Dialog>
  );
}

/** In-app notifications (ids only on the server; text built for the reader when read). */
export function NotificationBell({ treeId }: { treeId: string }) {
  const { t } = useTranslation();
  const notes = useNotifications(treeId);
  const markRead = useMarkNotificationsRead(treeId);
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: Event) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("focusin", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("focusin", onClick);
    };
  }, [open]);
  const unread = notes.data?.unread ?? 0;
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className="relative grid size-11 place-items-center rounded-full hover:bg-parchment-deep"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={unread ? t("review.notificationsUnread", { count: unread }) : t("review.notifications")}
        onClick={() => setOpen((o) => !o)}
      >
        <Bell className="size-6" aria-hidden />
        {unread > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-5 rounded-full bg-kumkum-700 px-1 text-center text-xs font-semibold leading-5 text-white" aria-hidden>
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div id={panelId} className="fixed inset-x-3 top-16 z-50 rounded-xl border sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-96 border-stone-200 bg-white p-2 shadow-lg">
          <div className="flex items-center justify-between px-1 pb-1">
            <h2 className="px-1 text-lg font-semibold">{t("review.notifications")}</h2>
            {unread > 0 && (
              <button type="button" className="min-h-11 px-1 text-sm text-kumkum-800 underline" onClick={() => markRead.mutate([])}>
                {t("review.markAllRead")}
              </button>
            )}
          </div>
          {(notes.data?.items ?? []).length === 0 ? (
            <p className="px-2 py-3 text-base text-ink-muted">{t("review.noNotifications")}</p>
          ) : (
            <ul className="max-h-80 divide-y divide-stone-100 overflow-auto">
              {notes.data!.items.map((n) => (
                <li key={n.id}>
                  <Link
                    to={notificationHref(treeId, n)}
                    className={`block rounded px-2 py-3 text-base leading-snug hover:bg-parchment ${n.read ? "text-ink-muted" : "font-medium"}`}
                    onClick={() => {
                      if (!n.read) markRead.mutate([n.id]);
                      setOpen(false);
                    }}
                  >
                    {n.text}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** Where a notification leads; a "made more private" notice opens the record (ADR-0027 §5). */
export function notificationHref(treeId: string, n: Pick<NotificationOut, "kind" | "proposal_id" | "subject_id">): string {
  if (n.kind === "document_narrowed" && n.subject_id) return `/t/${treeId}/documents/${n.subject_id}`;
  if (n.kind === "tradition_narrowed" && n.subject_id) return `/t/${treeId}/traditions/${n.subject_id}`;
  if (n.kind === "claim_waiting") return `/t/${treeId}/admin/claims`;
  if (n.kind === "claim_approved") return `/t/${treeId}/tree`;
  if (n.kind === "question_answered") return `/t/${treeId}/questions`;
  // an invitation about to end (ADR-0046 §5): the claim link is made again on the person's page
  if (n.kind === "claim_invite_expiring" && n.subject_id) return `/t/${treeId}/people/${n.subject_id}`;
  if (n.kind === "invitation_expiring") return `/t/${treeId}/invite`;
  if (n.kind === "claim_invite_expiring") return `/t/${treeId}/people`;
  if (n.kind.startsWith("nomination_")) return `/t/${treeId}/admin/members`;
  return n.proposal_id ? `/t/${treeId}/review/${n.proposal_id}` : `/t/${treeId}/review`;
}

/**
 * "Already in the tree?" while adding someone (ADR-0021 §8): candidates with reasons, from people
 * the user can already see. Nothing is chosen for the user.
 */
export function DuplicatePanel({
  treeId,
  check,
  onUse,
}: {
  treeId: string;
  check: DuplicateCheckIn | null;
  onUse?: (person: { id: string; display_name: string }) => void;
}) {
  const { t } = useTranslation();
  const debounced = useDebounced(check ? JSON.stringify(check) : "", 600);
  const parsed = debounced ? (JSON.parse(debounced) as DuplicateCheckIn) : null;
  const res = useDuplicateCheck(treeId, parsed);
  const [dismissed, setDismissed] = useState<string>("");
  const cands = res.data?.candidates ?? [];
  if (!parsed || cands.length === 0 || dismissed === debounced) return null;
  return (
    <section className="rounded-md border border-sky-200 bg-sky-50 p-3 text-sm" role="status" aria-live="polite">
      <h3 className="flex items-center gap-1 font-semibold">
        <Users className="size-4" aria-hidden />
        {t("review.dupTitle")}
      </h3>
      <ul className="mt-2 space-y-2">
        {cands.map((c) => (
          <li key={c.person.id} className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <Link to={`/t/${treeId}/people/${c.person.id}`} target="_blank" rel="noreferrer" className="font-medium text-kumkum-800 underline">
                {c.person.display_name}
              </Link>
              <span className="ml-1 text-sm text-ink-muted">{c.reasons.map((r) => duplicateReason(r, t)).join(" · ")}</span>
            </span>
            {onUse && (
              <Button size="sm" variant="secondary" onClick={() => onUse({ id: c.person.id, display_name: c.person.display_name })}>
                {t("review.dupUse")}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className="mt-2 text-xs text-ink-muted underline" onClick={() => setDismissed(debounced)}>
        {t("review.dupSomeoneElse")}
      </button>
    </section>
  );
}

/** The duplicate check for a person being typed in; null until there is a name to check. */
export function duplicateCheckFor(
  draft: PersonDraft,
  links: { parentIds?: string[]; spouseIds?: string[]; excludeIds?: string[] } = {},
): DuplicateCheckIn | null {
  const names = draft.names
    .map((n) => ({ given_name: (n.given_name ?? "").trim() || null, surname: (n.surname ?? "").trim() || null }))
    .filter((n) => (n.given_name ?? "").length >= 2 || (n.surname ?? "").length >= 2)
    .slice(0, 5);
  if (!names.length || !names.some((n) => n.given_name)) return null;
  return {
    names,
    birth_year: draft.birth.date.year ?? null,
    sex_at_birth: draft.sex_at_birth || null,
    parent_ids: links.parentIds ?? [],
    spouse_ids: links.spouseIds ?? [],
    birth_place_id: draft.birth.place.place_id ?? null,
    exclude_ids: links.excludeIds ?? [],
  };
}
