import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ApiError, api } from "../client";
import type { components } from "../schema";

export type TableItem = components["schemas"]["TableItemOut"];
export type TableDetail = components["schemas"]["TableDetailOut"];
export type TableColumn = components["schemas"]["ColumnOut"];
export type Cell = string | number | boolean | null;
export type Row = Record<string, Cell>;

/** A refusal is an answer, not a fault to try again. */
const retry = (count: number, error: unknown) => !(error instanceof ApiError && error.status < 500) && count < 2;

export const useSystemSession = () =>
  useQuery({
    queryKey: ["sysadmin", "session"],
    queryFn: ({ signal }) => api.get<components["schemas"]["SystemSessionOut"]>("/admin/system/session", undefined, signal),
    staleTime: 60_000,
    retry,
  });

export const useDataTables = () =>
  useQuery({
    queryKey: ["sysadmin", "tables"],
    queryFn: ({ signal }) => api.get<components["schemas"]["TableListOut"]>("/admin/system/tables", undefined, signal),
    staleTime: 60_000,
    retry,
  });

export const useDataTable = (name: string) =>
  useQuery({
    queryKey: ["sysadmin", "table", name],
    queryFn: ({ signal }) => api.get<TableDetail>(`/admin/system/tables/${encodeURIComponent(name)}`, undefined, signal),
    staleTime: 60_000,
    retry,
  });

/** One page of rows. Each request is recorded on the server, so none is made just for coming back to the tab. */
export const useTableRows = (name: string, q: string, where: string[], cursor: string | undefined) =>
  useQuery({
    queryKey: ["sysadmin", "rows", name, q, where, cursor],
    queryFn: ({ signal }) =>
      api.get<{ items: Row[]; next_cursor: string | null }>(`/admin/system/tables/${encodeURIComponent(name)}/rows`, { q: q || undefined, where, cursor }, signal),
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry,
  });
