import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import {
  useMyConsents,
  useNotice,
  useSetPermission,
  useWithdrawChildConsent,
  useWithdrawConsentAll,
  useWithdrawTreeStatement,
} from "../../api/hooks/consent";
import type { MyConsents, NoticeOut } from "../../api/types";
import { formatDay, formatMoment } from "../../lib/dates";
import { siteInfo } from "../../lib/siteInfo";
import { Switch } from "../reminders/Switch";
import { Badge } from "../ui/Badge";
import { Button, ButtonLink } from "../ui/Button";
import { ConfirmDialog } from "../ui/Dialog";
import { ErrorAlert, LiveRegion, Spinner } from "../ui/feedback";

/** Everything the reader agreed to, in one place: change it, read it again, take it back (ADR-0051 §4). */
export function PermissionsSection() {
  const { t, i18n } = useTranslation();
  const mine = useMyConsents();
  const notice = useNotice(i18n.language);
  const ref = useRef<HTMLElement>(null);
  const { hash } = useLocation();
  const ready = !!mine.data && !!notice.data;
  useEffect(() => {
    if (ready && hash === "#permissions") ref.current?.scrollIntoView?.({ block: "start" });
  }, [ready, hash]);
  return (
    <section ref={ref} id="permissions" className="card scroll-mt-20 space-y-5 p-5" aria-labelledby="acc-permissions">
      <div>
        <h2 id="acc-permissions" className="font-display text-lg font-semibold">
          {t("permissions.title")}
        </h2>
        <p className="mt-1 text-base text-ink-muted">{t("permissions.intro")}</p>
      </div>
      {(mine.isLoading || notice.isLoading) && <Spinner />}
      <ErrorAlert error={mine.error || notice.error} />
      {mine.data && notice.data && <Permissions mine={mine.data} notice={notice.data} />}
    </section>
  );
}

function Permissions({ mine, notice }: { mine: MyConsents; notice: NoticeOut }) {
  const { t, i18n } = useTranslation();
  const day = (d: string) => formatDay(d, i18n.language);
  const main = mine.history.find((h) => h.purpose === "core");
  const given = mine.state === "given";
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-parchment-deep p-4">
        <div className="min-w-0 flex-1 basis-56">
          <p className="font-semibold">{t("permissions.main")}</p>
          <p className="text-base">
            {main && !main.withdrawn_at && !main.superseded_at
              ? t("permissions.givenOn", { date: day(main.granted_at) })
              : mine.state === "withdrawn"
                ? t("permissions.withdrawnOn", { date: day(main?.withdrawn_at ?? new Date().toISOString()) })
                : t("permissions.notGiven")}
          </p>
        </div>
        {!given && <ButtonLink to="/consent">{t("permissions.readConfirm")}</ButtonLink>}
      </div>
      {given && <OptionalSwitches mine={mine} notice={notice} />}
      <Statements mine={mine} />
      <History mine={mine} notice={notice} />
      {mine.state !== "withdrawn" && <Withdraw never={!main} />}
    </>
  );
}

function OptionalSwitches({ mine, notice }: { mine: MyConsents; notice: NoticeOut }) {
  const { t } = useTranslation();
  const set = useSetPermission();
  const id = useId();
  return (
    <div>
      <h3 className="font-semibold">{t("permissions.optional")}</h3>
      <ul lang={notice.language} className="mt-1 divide-y divide-stone-200">
        {notice.options.map((o) => (
          <li key={o.purpose} className="flex items-start gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p id={`${id}-${o.purpose}`} className="font-medium">
                {o.title}
              </p>
              <p id={`${id}-${o.purpose}-d`} className="text-base text-ink-muted">
                {o.text}
              </p>
            </div>
            <Switch
              checked={mine.allowed.includes(o.purpose)}
              disabled={set.isPending}
              labelledBy={`${id}-${o.purpose}`}
              describedBy={`${id}-${o.purpose}-d`}
              onChange={(allow) => set.mutate({ purpose: o.purpose, notice, allow })}
            />
          </li>
        ))}
      </ul>
      <ErrorAlert error={set.error} />
      <LiveRegion message={set.isSuccess ? t("common.saved") : ""} />
    </div>
  );
}

function Statements({ mine }: { mine: MyConsents }) {
  const { t, i18n } = useTranslation();
  const tree = useWithdrawTreeStatement();
  const child = useWithdrawChildConsent();
  const [asking, setAsking] = useState<{ title: string; body: string; run: () => Promise<unknown> } | null>(null);
  const day = (d: string) => formatDay(d, i18n.language);
  const busy = tree.isPending || child.isPending;
  const active = mine.tree_statements.filter((s) => !s.withdrawn_at);
  const latest = active.filter((s, i) => active.findIndex((x) => x.tree_id === s.tree_id) === i);
  const children = mine.children.filter((c) => !c.withdrawn_at);
  if (!latest.length && !children.length) return null;
  const row = (key: string, title: string, when: string, body: ReactNode, onWithdraw: () => void, name: string) => (
    <li key={key} className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <p className="font-medium [overflow-wrap:anywhere]">{title}</p>
          <p className="text-base text-ink-muted">{when}</p>
        </div>
        <Button variant="secondary" aria-label={name} onClick={onWithdraw}>
          {t("permissions.takeBack")}
        </Button>
      </div>
      {body}
    </li>
  );
  return (
    <div>
      <h3 className="font-semibold">{t("permissions.others")}</h3>
      <ul className="mt-1 divide-y divide-stone-200">
        {latest.map((s) =>
          row(
            s.tree_id,
            t("permissions.treeStatement", { tree: s.tree_name }),
            t("permissions.givenOn", { date: day(s.accepted_at) }),
            s.wording && <Wording text={s.wording} language={s.language} />,
            () => setAsking({ title: t("permissions.treeTitle"), body: t("permissions.treeBody", { tree: s.tree_name }), run: () => tree.mutateAsync(s.tree_id) }),
            t("permissions.takeBackNamed", { name: s.tree_name }),
          ),
        )}
        {children.map((c) =>
          row(
            c.id,
            t("permissions.child", { child: c.child_name, tree: c.tree_name }),
            t("permissions.givenOn", { date: day(c.granted_at) }),
            null,
            () => setAsking({ title: t("permissions.childTitle", { child: c.child_name }), body: t("permissions.childBody"), run: () => child.mutateAsync({ treeId: c.tree_id, id: c.id }) }),
            t("permissions.takeBackNamed", { name: c.child_name }),
          ),
        )}
      </ul>
      <ConfirmDialog
        open={!!asking}
        onClose={() => setAsking(null)}
        title={asking?.title ?? ""}
        body={asking?.body}
        confirmLabel={t("permissions.takeBack")}
        loading={busy}
        onConfirm={() => void asking?.run().then(() => setAsking(null), () => undefined)}
      >
        <ErrorAlert error={tree.error || child.error} />
      </ConfirmDialog>
    </div>
  );
}

function Wording({ text, language }: { text: string; language: string }) {
  const { t } = useTranslation();
  return (
    <details className="group">
      <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-base font-medium text-kumkum-800">
        {t("permissions.wording")}
        <ChevronDown className="size-5 group-open:rotate-180" aria-hidden />
      </summary>
      <p lang={language} className="rounded-lg bg-parchment-deep p-3 text-base leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">
        {text}
      </p>
    </details>
  );
}

function History({ mine, notice }: { mine: MyConsents; notice: NoticeOut }) {
  const { t, i18n } = useTranslation();
  if (!mine.history.length) return null;
  const at = (d: string) => formatMoment(d, i18n.language);
  const name = (purpose: string) => notice.options.find((o) => o.purpose === purpose)?.title ?? t("permissions.main");
  return (
    <details className="group/history">
      <summary className="flex min-h-11 cursor-pointer items-center text-base font-semibold">
        {t("permissions.history")}
        <ChevronDown className="ml-auto size-5 group-open/history:rotate-180" aria-hidden />
      </summary>
      <ol className="divide-y divide-stone-200">
        {mine.history.map((h) => (
          <li key={h.id} className="py-3">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
              <span lang={h.purpose === "core" ? undefined : notice.language}>{name(h.purpose)}</span>
              <Badge tone={h.withdrawn_at || h.superseded_at ? "stone" : "green"}>
                {t(h.method === "refused" ? "permissions.refused" : h.withdrawn_at ? "permissions.takenBack" : h.superseded_at ? "permissions.replaced" : "permissions.active")}
              </Badge>
            </p>
            <p className="text-base text-ink-muted">
              {h.method === "refused" ? t("permissions.refusedAt", { when: at(h.granted_at) }) : t("permissions.givenAt", { when: at(h.granted_at) })}
              {h.withdrawn_at && h.method !== "refused" && <> · {t("permissions.takenBackAt", { when: at(h.withdrawn_at) })}</>}
              {" · "}
              {t("permissions.version", { version: h.notice_version, language: t(`permissions.lang.${h.language}`, { defaultValue: h.language }) })}
            </p>
            <Wording text={h.wording} language={h.language} />
          </li>
        ))}
      </ol>
    </details>
  );
}

function Withdraw({ never }: { never: boolean }) {
  const { t } = useTranslation();
  const withdraw = useWithdrawConsentAll();
  const [open, setOpen] = useState(false);
  const email = siteInfo().privacyEmail;
  const word = never ? "refuse" : "withdraw";
  return (
    <div className="border-t border-stone-200 pt-4">
      <h3 className="font-semibold">{t(`permissions.${word}.title`)}</h3>
      <p className="mt-1 mb-3 max-w-[68ch] text-base text-ink-muted">{t("permissions.withdraw.hint")}</p>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t(`permissions.${word}.button`)}
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t(`permissions.${word}.confirmTitle`)}
        body={t("permissions.withdraw.body")}
        confirmLabel={t(`permissions.${word}.button`)}
        danger
        loading={withdraw.isPending}
        onConfirm={() => withdraw.mutate(undefined, { onSuccess: () => setOpen(false) })}
      >
        <p className="mt-3 text-base">
          {t("permissions.withdraw.erase")}{" "}
          <a href={`mailto:${email}`} className="font-medium text-kumkum-800 underline">
            {email}
          </a>
        </p>
        <ErrorAlert error={withdraw.error} />
      </ConfirmDialog>
      <p className="mt-3 text-base">
        <Link to="/privacy#privacy-consent" className="text-kumkum-800 underline">
          {t("permissions.policy")}
        </Link>
      </p>
    </div>
  );
}
