import { Fragment, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BookOpen, EyeOff, History, Lock, User } from "lucide-react";
import type { TableDetail, TableItem } from "../../api/hooks/sysadmin";
import { Button } from "../../components/ui/Button";
import { dateLocale } from "../../lib/daysAway";

export type Group = TableItem["group"];
export const GROUPS: Group[] = ["family", "accounts", "reference", "audit"];
const LOOK = {
  family: { icon: Lock, tone: "text-kumkum-800" },
  accounts: { icon: User, tone: "text-haldi-700" },
  reference: { icon: BookOpen, tone: "text-leaf-700" },
  audit: { icon: History, tone: "text-indigo-deep" },
} as const;

export function GroupLabel({ group }: { group: Group }) {
  const { t } = useTranslation();
  const { icon: Icon, tone } = LOOK[group];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium ${tone}`}>
      <Icon className="size-4 shrink-0" aria-hidden />
      {t(`sysadmin.groups.${group}`)}
    </span>
  );
}

/** "Hidden" and "Never shown" are told by an icon as well as the word. */
export function ValuesLabel({ values }: { values: TableDetail["columns"][number]["values"] }) {
  const { t } = useTranslation();
  const closed = values === "hidden" || values === "never";
  return (
    <span className={`inline-flex items-center gap-1.5 ${closed ? "text-ink-muted" : ""}`}>
      {closed && <EyeOff className="size-4 shrink-0" aria-hidden />}
      {t(`sysadmin.values.${values}`)}
    </span>
  );
}

/** Counts, changes and days as they are written in India. An unknown count is never written as 0. */
export function useNumbers() {
  const { t, i18n } = useTranslation();
  const locale = dateLocale(i18n.language);
  const number = (n: number, sign = false) => new Intl.NumberFormat(locale, sign ? { signDisplay: "exceptZero" } : undefined).format(n);
  return {
    number,
    rows: (x: { rows: number | null; few: boolean }) => (x.few ? t("sysadmin.few") : x.rows === null ? t("sysadmin.unknown") : number(x.rows)),
    change: (x: { change: number | null }) => (x.change === null ? t("sysadmin.unknown") : number(x.change, true)),
    day: (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, { dateStyle: "medium", timeZone: "UTC" }),
  };
}

export interface TableColumnDef<T> {
  id: string;
  label: string;
  cell: (row: T, index: number) => ReactNode;
  numeric?: boolean;
  /** On a phone: written without its label because it speaks for itself. */
  plain?: boolean;
  /** On a phone: beside the others on one line instead of a line of its own. */
  inline?: boolean;
}

/**
 * A table that becomes a list of short rows on a phone, so nothing scrolls sideways. The roles are
 * written out because browsers drop a table's own meaning once its rows are drawn as blocks.
 */
/* eslint-disable jsx-a11y/no-redundant-roles, jsx-a11y/no-interactive-element-to-noninteractive-role */
export function DataTable<T>({ label, columns, rows, rowKey, below }: { label: string; columns: TableColumnDef<T>[]; rows: T[]; rowKey: (row: T, i: number) => string; below?: (row: T, i: number) => ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
      <table role="table" aria-label={label} className="w-full border-collapse max-md:block">
        <thead role="rowgroup" className="bg-parchment-deep max-md:sr-only">
          <tr role="row">
            {columns.map((c) => (
              <th key={c.id} role="columnheader" scope="col" className={`px-3.5 py-2.5 text-sm font-semibold ${c.numeric ? "text-right" : "text-left"}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="max-md:block">
          {rows.map((row, i) => {
            const more = below?.(row, i);
            return (
              <Fragment key={rowKey(row, i)}>
                <tr role="row" className="border-t border-stone-200 max-md:block max-md:px-4 max-md:py-3 max-md:first:border-0 md:hover:bg-parchment">
                  {columns.map((c) => (
                    <td
                      key={c.id}
                      role="cell"
                      className={`align-top [overflow-wrap:anywhere] md:px-3.5 md:py-2.5 ${c.numeric ? "tabular-nums md:whitespace-nowrap md:text-right" : ""} ${c.inline ? "max-md:mr-4 max-md:inline-block max-md:text-sm" : "max-md:block max-md:py-0.5"}`}
                    >
                      {!c.plain && (
                        <span aria-hidden className="mr-1.5 text-sm text-ink-muted md:hidden">
                          {c.label}
                        </span>
                      )}
                      {c.cell(row, i)}
                    </td>
                  ))}
                </tr>
                {more && (
                  <tr role="row" className="max-md:block">
                    <td role="cell" colSpan={columns.length} className="bg-parchment px-4 py-3 max-md:block">
                      {more}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export const PAGE = 50;

/** The way back to earlier pages. Another question (a search, a filter) starts at the first page again. */
export function usePages(question: string) {
  const [trail, setTrail] = useState<{ question: string; cursors: string[] }>({ question, cursors: [] });
  const cursors = trail.question === question ? trail.cursors : [];
  return { cursors, cursor: cursors[cursors.length - 1], from: cursors.length * PAGE + 1, go: (next: string[]) => setTrail({ question, cursors: next }) };
}

export function Pager({ pages, count, next, busy }: { pages: ReturnType<typeof usePages>; count: number; next?: string | null; busy: boolean }) {
  const { t } = useTranslation();
  const { cursors, from, go } = pages;
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p role="status" className="text-sm text-ink-muted">
        {t("sysadmin.range", { from, to: from + count - 1 })}
      </p>
      {(cursors.length > 0 || next) && (
        <div className="flex gap-2">
          <Button variant="secondary" disabled={!cursors.length || busy} onClick={() => go(cursors.slice(0, -1))}>
            {t("sysadmin.previous")}
          </Button>
          <Button variant="secondary" disabled={!next || busy} onClick={() => next && go([...cursors, next])}>
            {t("sysadmin.next")}
          </Button>
        </div>
      )}
    </div>
  );
}
