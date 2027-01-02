import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useDataTables, type TableItem } from "../../api/hooks/sysadmin";
import { Button } from "../../components/ui/Button";
import { EmptyState, ListSkeleton, PageHeader } from "../../components/ui/feedback";
import { Field, Select, TextInput } from "../../components/ui/form";
import { useSearchParamInput } from "../../lib/useSearchParamInput";
import { AdminError } from "./AdminShell";
import { DataTable, GROUPS, GroupLabel, useNumbers } from "./parts";

const size = (x: TableItem) => (x.few ? 5 : (x.rows ?? -1));

/** Every table of the app: what it holds and how much. No family's row is ever here (ADR-0057). */
export function DataTablesPage() {
  const { t } = useTranslation();
  const tables = useDataTables();
  const [params, setParams] = useSearchParams();
  const search = useSearchParamInput();
  const show = useNumbers();
  const group = params.get("group") ?? "";
  const sort = params.get("sort") ?? "";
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

  if (tables.error) return <AdminError error={tables.error} />;
  const all = tables.data?.items ?? [];
  const q = search.debounced.toLowerCase();
  // the technical name is matched with spaces too: "name record" finds name_record
  const column = (x: TableItem) => x.column_names.find((c) => c.includes(q) || c.replaceAll("_", " ").includes(q));
  const direct = (x: TableItem) => [x.name, x.name.replaceAll("_", " "), t(`sysadmin.tables.${x.name}`).toLowerCase()].some((s) => s.includes(q));
  const found = all.filter((x) => (!group || x.group === group) && (!q || direct(x) || column(x)));
  if (sort === "rows") found.sort((a, b) => size(b) - size(a));

  const clear = () => {
    search.setValue("");
    setParams({}, { replace: true });
  };
  return (
    <>
      <PageHeader title={t("sysadmin.data")} subtitle={tables.data && t("sysadmin.dataHint", { total: all.length })} />
      {!tables.data ? (
        <ListSkeleton />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-3 sm:gap-4">
            <Field label={t("sysadmin.search")} className="w-full sm:max-w-sm sm:flex-1">
              {(p) => <TextInput {...p} type="search" autoComplete="off" value={search.value} onChange={(e) => search.setValue(e.target.value)} />}
            </Field>
            <Field label={t("sysadmin.group")} className="min-w-36 max-sm:flex-1">
              {(p) => (
                <Select {...p} value={group} onChange={(e) => set("group", e.target.value)}>
                  <option value="">{t("sysadmin.allGroups")}</option>
                  {GROUPS.map((g) => (
                    <option key={g} value={g}>
                      {t(`sysadmin.groups.${g}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={t("sysadmin.sort")} className="min-w-36 max-sm:flex-1">
              {(p) => (
                <Select {...p} value={sort} onChange={(e) => set("sort", e.target.value)}>
                  <option value="">{t("sysadmin.sortName")}</option>
                  <option value="rows">{t("sysadmin.sortRows")}</option>
                </Select>
              )}
            </Field>
          </div>
          <p role="status" className="mb-2 text-sm text-ink-muted">
            {t("sysadmin.found", { n: found.length, total: all.length })}
          </p>
          {found.length ? (
            <DataTable
              label={t("sysadmin.data")}
              rows={found}
              rowKey={(x) => x.name}
              columns={[
                {
                  id: "table",
                  label: t("sysadmin.head.table"),
                  plain: true,
                  cell: (x) => (
                    <Link to={`/admin/data/${x.name}`} className="inline-block py-0.5 font-mono text-[0.9375rem] text-kumkum-800 underline underline-offset-3">
                      {x.name}
                    </Link>
                  ),
                },
                {
                  id: "holds",
                  label: t("sysadmin.head.holds"),
                  plain: true,
                  cell: (x) => (
                    <>
                      {t(`sysadmin.tables.${x.name}`)}
                      {q && !direct(x) && <span className="block text-sm text-ink-muted">{t("sysadmin.hasColumn", { name: column(x) })}</span>}
                    </>
                  ),
                },
                { id: "group", label: t("sysadmin.head.group"), plain: true, inline: true, cell: (x) => <GroupLabel group={x.group} /> },
                { id: "rows", label: t("sysadmin.head.rows"), numeric: true, inline: true, cell: (x) => show.rows(x) },
                { id: "change", label: t("sysadmin.head.change"), numeric: true, inline: true, cell: (x) => show.change(x) },
              ]}
            />
          ) : (
            <EmptyState title={q ? t("sysadmin.none", { q: search.debounced }) : t("sysadmin.noneGroup")} action={<Button variant="secondary" onClick={clear}>{t("sysadmin.clear")}</Button>}>
              {t("sysadmin.noneHint")}
            </EmptyState>
          )}
          <p className="mt-3 text-sm text-ink-muted">{tables.data.counted_on ? t("sysadmin.counted", { date: show.day(tables.data.counted_on) }) : t("sysadmin.notCounted")}</p>
        </>
      )}
    </>
  );
}
