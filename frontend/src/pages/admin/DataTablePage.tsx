import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Lock } from "lucide-react";
import { ApiError } from "../../api/client";
import { useDataTable, useTableRows, type Cell, type Row, type TableDetail } from "../../api/hooks/sysadmin";
import { Button } from "../../components/ui/Button";
import { EmptyState, ListSkeleton, PageHeader } from "../../components/ui/feedback";
import { Field, Select, TextInput } from "../../components/ui/form";
import { Tabs } from "../../components/ui/Tabs";
import { langOfText } from "../../lib/names";
import { useSearchParamInput } from "../../lib/useSearchParamInput";
import { AdminError } from "./AdminShell";
import { DataTable, GroupLabel, ValuesLabel, useNumbers } from "./parts";

const PAGE = 50;
const SECRET = ["auth_token", "phone_code"];

function CellValue({ value, masked }: { value: Cell | undefined; masked: boolean }) {
  const { t } = useTranslation();
  const { day } = useNumbers();
  if (value === null || value === undefined) return <span className="text-ink-muted">–</span>;
  if (typeof value === "boolean") return <>{t(value ? "sysadmin.yes" : "sysadmin.no")}</>;
  // codes, years and positions are written as they are stored, never with thousands commas
  if (typeof value === "number") return <>{String(value)}</>;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return <>{day(value)}</>;
  return (
    <span lang={langOfText(value)}>
      {value}
      {masked && <span className="sr-only"> ({t("sysadmin.masked")})</span>}
    </span>
  );
}

function Columns({ table }: { table: TableDetail }) {
  const { t } = useTranslation();
  return (
    <DataTable
      label={t("sysadmin.columnsTab", { n: table.columns.length })}
      rows={table.columns}
      rowKey={(c) => c.name}
      columns={[
        { id: "column", label: t("sysadmin.head.column"), plain: true, cell: (c) => <span className="font-mono text-[0.9375rem]">{c.name}</span> },
        { id: "kind", label: t("sysadmin.head.kind"), cell: (c) => t(`sysadmin.kinds.${c.kind}`) },
        { id: "required", label: t("sysadmin.head.required"), cell: (c) => t(c.required ? "sysadmin.yes" : "sysadmin.no") },
        {
          id: "pointsTo",
          label: t("sysadmin.head.pointsTo"),
          cell: (c) =>
            c.points_to ? (
              <Link to={`/admin/data/${c.points_to}`} className="inline-block py-0.5 font-mono text-[0.9375rem] text-kumkum-800 underline underline-offset-3">
                {c.points_to}
              </Link>
            ) : (
              "–"
            ),
        },
        { id: "values", label: t("sysadmin.head.values"), cell: (c) => <ValuesLabel values={c.values} /> },
      ]}
    />
  );
}

/** Why the rows of this table are not here; the request is not even made. */
function ClosedRows({ table }: { table: TableDetail }) {
  const { t } = useTranslation();
  const why = SECRET.includes(table.name) ? "secret" : table.group === "audit" ? "audit" : "family";
  return (
    <div className="flex max-w-3xl gap-3 rounded-xl border border-stone-200 bg-white p-5">
      <Lock className="mt-1 size-5 shrink-0 text-kumkum-800" aria-hidden />
      <div>
        <h2 className="font-display text-xl font-semibold">{t(`sysadmin.closed.${why}.title`)}</h2>
        <p className="mt-1">{t(`sysadmin.closed.${why}.body`)}</p>
        <p className="mt-1">{t("sysadmin.closed.still")}</p>
      </div>
    </div>
  );
}

function Rows({ table }: { table: TableDetail }) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const search = useSearchParamInput();
  const where = params.getAll("where");
  // the way back to earlier pages; another question starts at the first page again
  const question = JSON.stringify([search.debounced, where]);
  const [trail, setTrail] = useState<{ question: string; cursors: string[] }>({ question, cursors: [] });
  const cursors = trail.question === question ? trail.cursors : [];
  const rows = useTableRows(table.name, search.debounced, where, cursors[cursors.length - 1]);

  const go = (next: string[]) => setTrail({ question, cursors: next });
  // remembered with its page, so that another page or question opens with every row closed
  const [opened, setOpened] = useState("");
  const rowId = (i: number) => `${question}|${cursors.length}|${i}`;
  const label = (c: string) => t(`sysadmin.columns.${c}`, { defaultValue: c });
  const masked = (c: string) => table.columns.find((x) => x.name === c)?.values === "masked";
  const setFilter = (column: string, answer: string) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        const rest = next.getAll("where").filter((w) => !w.startsWith(`${column}:`));
        next.delete("where");
        for (const w of answer ? [...rest, `${column}:${answer}`] : rest) next.append("where", w);
        return next;
      },
      { replace: true },
    );
  };
  const clear = () => {
    search.setValue("");
    setParams({ tab: "rows" }, { replace: true });
  };

  if (rows.error && !rows.data) return <AdminError error={rows.error} />;
  const items = rows.data?.items ?? [];
  const from = cursors.length * PAGE + 1;
  return (
    <>
      <p className="mb-4 max-w-[70ch] text-ink-muted">
        {table.group === "accounts" && `${t("sysadmin.maskedRows")} `}
        {t("sysadmin.recorded")}
      </p>
      {(table.search.length > 0 || table.filters.length > 0) && (
        <div className="mb-4 flex flex-wrap gap-3 sm:gap-4">
          {table.search.length > 0 && (
            <Field label={t("sysadmin.searchRows")} hint={t("sysadmin.searchIn", { columns: table.search.map(label).join(", ") })} className="w-full sm:max-w-sm sm:flex-1">
              {(p) => <TextInput {...p} type="search" autoComplete="off" maxLength={100} value={search.value} onChange={(e) => search.setValue(e.target.value)} />}
            </Field>
          )}
          {table.filters.map((c) => (
            <Field key={c} label={label(c)} className="min-w-36 max-sm:flex-1">
              {(p) => (
                <Select {...p} value={where.find((w) => w.startsWith(`${c}:`))?.slice(c.length + 1) ?? ""} onChange={(e) => setFilter(c, e.target.value)}>
                  <option value="">{t("sysadmin.any")}</option>
                  <option value="yes">{t("sysadmin.yes")}</option>
                  <option value="no">{t("sysadmin.no")}</option>
                </Select>
              )}
            </Field>
          ))}
        </div>
      )}
      {rows.error && <AdminError error={rows.error} />}
      {!rows.data ? (
        <ListSkeleton />
      ) : items.length === 0 ? (
        <EmptyState
          title={t(search.debounced || where.length ? "sysadmin.noRowsMatch" : "sysadmin.noRows")}
          action={(search.debounced || where.length > 0) && <Button variant="secondary" onClick={clear}>{t("sysadmin.showAll")}</Button>}
        />
      ) : (
        <div aria-busy={rows.isPlaceholderData || search.pending} className={rows.isPlaceholderData ? "opacity-60" : ""}>
          <DataTable<Row>
            label={t(`sysadmin.tables.${table.name}`)}
            rows={items}
            rowKey={(_, i) => `${from + i}`}
            columns={[
              ...table.lead.map((c) => ({ id: c, label: label(c), cell: (r: Row) => <CellValue value={r[c]} masked={masked(c)} /> })),
              {
                id: "details",
                label: t("sysadmin.details"),
                plain: true,
                cell: (_: Row, i: number) => (
                  <Button variant="ghost" size="sm" className="-my-1.5 -ml-3" aria-expanded={opened === rowId(i)} aria-label={t("sysadmin.detailsOf", { n: from + i })} onClick={() => setOpened(opened === rowId(i) ? "" : rowId(i))}>
                    {t(opened === rowId(i) ? "sysadmin.hideDetails" : "sysadmin.details")}
                  </Button>
                ),
              },
            ]}
            below={(r, i) =>
              opened === rowId(i) && (
                <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[minmax(10rem,auto)_1fr]">
                  {table.columns
                    .filter((c) => c.name in r)
                    .map((c) => (
                      <div key={c.name} className="contents">
                        <dt className="font-mono text-sm text-ink-muted">{c.name}</dt>
                        <dd className="[overflow-wrap:anywhere] max-sm:mb-1">
                          <CellValue value={r[c.name]} masked={c.values === "masked"} />
                        </dd>
                      </div>
                    ))}
                </dl>
              )
            }
          />
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-sm text-ink-muted">
              {t("sysadmin.range", { from, to: from + items.length - 1 })}
            </p>
            {(cursors.length > 0 || rows.data.next_cursor) && (
              <div className="flex gap-2">
                <Button variant="secondary" disabled={!cursors.length || rows.isPlaceholderData} onClick={() => go(cursors.slice(0, -1))}>
                  {t("sysadmin.previous")}
                </Button>
                <Button variant="secondary" disabled={!rows.data.next_cursor || rows.isPlaceholderData} onClick={() => rows.data.next_cursor && go([...cursors, rows.data.next_cursor])}>
                  {t("sysadmin.next")}
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/** One table: its columns, and its rows where ADR-0057 allows them. */
export function DataTablePage() {
  const { t } = useTranslation();
  const { table: name = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const table = useDataTable(name);
  const show = useNumbers();
  const missing = table.error instanceof ApiError && table.error.status === 404;
  return (
    <>
      <Link to="/admin/data" className="mb-2 inline-flex min-h-11 items-center gap-1 text-kumkum-800 underline underline-offset-3">
        <ArrowLeft className="size-4" aria-hidden />
        {t("sysadmin.all")}
      </Link>
      {missing ? (
        <PageHeader title={t("sysadmin.unknownTable")} />
      ) : table.error ? (
        <AdminError error={table.error} />
      ) : !table.data ? (
        <ListSkeleton />
      ) : (
        <>
          <PageHeader title={t(`sysadmin.tables.${table.data.name}`)} />
          <p className="-mt-3 mb-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-ink-muted">
            <span className="font-mono text-[0.9375rem]">{table.data.name}</span>
            <GroupLabel group={table.data.group} />
            <span>{t("sysadmin.rowsCount", { n: show.rows(table.data) })}</span>
            <span>{t("sysadmin.changeCount", { n: show.change(table.data) })}</span>
          </p>
          <Tabs
            label={t("sysadmin.sections")}
            tabs={[
              { id: "columns", label: t("sysadmin.columnsTab", { n: table.data.columns.length }) },
              { id: "rows", label: t("sysadmin.rowsTab") },
            ]}
            active={params.get("tab") === "rows" ? "rows" : "columns"}
            onChange={(id) => setParams(id === "rows" ? { tab: "rows" } : {}, { replace: true })}
          >
            {params.get("tab") !== "rows" ? <Columns table={table.data} /> : table.data.rows_open ? <Rows key={name} table={table.data} /> : <ClosedRows table={table.data} />}
          </Tabs>
        </>
      )}
    </>
  );
}
