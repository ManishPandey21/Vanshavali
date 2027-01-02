import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useActivity } from "../../api/hooks/sysadmin";
import { EmptyState, ListSkeleton, PageHeader } from "../../components/ui/feedback";
import { Field, Select } from "../../components/ui/form";
import { dateLocale } from "../../lib/daysAway";
import { AdminError } from "./AdminShell";
import { DataTable, Pager, usePages } from "./parts";

const PERIODS = [7, 30, 90, 365];

/** What administrators and operators did here (ADR-0057 §8). Entries of families are never among them. */
export function ActivityPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const who = params.get("who") ?? "";
  const days = PERIODS.find((d) => String(d) === params.get("days")) ?? 30;
  const pages = usePages(`${who}|${days}`);
  const seen = useActivity(who, days, pages.cursor);
  const set = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const when = (at: string) => new Date(at).toLocaleString(dateLocale(i18n.language), { dateStyle: "medium", timeStyle: "short" });
  const items = seen.data?.items ?? [];
  return (
    <>
      <PageHeader title={t("sysadmin.activity.title")} subtitle={t("sysadmin.activity.intro")} />
      <div className="mb-4 flex flex-wrap gap-3 sm:gap-4">
        <Field label={t("sysadmin.activity.administrator")} className="min-w-44 max-sm:flex-1">
          {(p) => (
            <Select {...p} value={who} onChange={(e) => set("who", e.target.value)}>
              <option value="">{t("sysadmin.activity.everyone")}</option>
              {seen.data?.administrators.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("sysadmin.activity.period")} className="min-w-44 max-sm:flex-1">
          {(p) => (
            <Select {...p} value={days} onChange={(e) => set("days", e.target.value)}>
              {PERIODS.map((n) => (
                <option key={n} value={n}>
                  {t("sysadmin.activity.lastDays", { n })}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      {seen.error ? (
        <AdminError error={seen.error} />
      ) : !seen.data ? (
        <ListSkeleton />
      ) : items.length === 0 ? (
        <EmptyState title={t("sysadmin.activity.none")} />
      ) : (
        <div aria-busy={seen.isPlaceholderData} className={seen.isPlaceholderData ? "opacity-60" : ""}>
          <DataTable
            label={t("sysadmin.activity.title")}
            rows={items}
            rowKey={(x, i) => `${x.at}-${i}`}
            columns={[
              { id: "when", label: t("sysadmin.activity.when"), plain: true, cell: (x) => <time dateTime={x.at} className="md:whitespace-nowrap">{when(x.at)}</time> },
              { id: "who", label: t("sysadmin.activity.who"), plain: true, cell: (x) => <span className="font-medium">{x.who ?? t("sysadmin.activity.operator")}</span> },
              { id: "what", label: t("sysadmin.activity.what"), plain: true, cell: (x) => t(`sysadmin.activity.did.${x.action}`, { subject: x.subject ?? "?", capability: x.capability ?? "?" }) },
            ]}
          />
          <Pager pages={pages} count={items.length} next={seen.data.next_cursor} busy={seen.isPlaceholderData} />
        </div>
      )}
    </>
  );
}
