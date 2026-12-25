import type { QueryClient } from "@tanstack/react-query";
import { hasSessionHint } from "../api/client";
import { meQuery } from "../api/hooks/auth";
import { homeQuery, modulesQuery } from "../api/hooks/home";
import { treeQuery } from "../api/hooks/trees";

/**
 * Everything the address already tells us is needed, asked for at once (audit item 62): who is
 * signed in, the tree, the page's code and, for Home, its news. Without this each answer waited for
 * the one before it. Nothing is asked for a visitor without a session, so nobody is sent anywhere.
 */
const PAGES: [RegExp, () => Promise<unknown>][] = [
  [/^$/, () => import("../pages/tree/DashboardPage")],
  [/^tree(\/|$)/, () => import("../pages/tree/TreeViewerPage")],
  [/^people$/, () => import("../pages/tree/PeoplePage")],
  [/^people\/(?!new$)[^/]+$/, () => import("../pages/tree/person/PersonProfilePage")],
  [/^memories$/, () => import("../pages/tree/MemoriesPage")],
  [/^calendar$/, () => import("../pages/tree/CalendarPage")],
];
const quiet = (p: Promise<unknown>) => void p.catch(() => undefined);

export function preload(qc: QueryClient, pathname = window.location.pathname): void {
  if (!hasSessionHint()) return;
  const inTree = /^\/t\/([0-9a-f-]{36})\/?(.*?)\/?$/i.exec(pathname);
  if (!inTree && pathname !== "/") return;
  quiet(qc.prefetchQuery(meQuery));
  if (!inTree) {
    quiet(import("../components/layout/AppShell"));
    return;
  }
  const [, treeId, page] = inTree as unknown as [string, string, string];
  quiet(import("../components/layout/TreeLayout"));
  const code = PAGES.find(([path]) => path.test(page));
  if (code) quiet(code[1]());
  quiet(qc.prefetchQuery(treeQuery(treeId)));
  quiet(qc.prefetchQuery(modulesQuery(treeId)));
  if (page === "") quiet(qc.prefetchQuery(homeQuery(treeId)));
}

/** Once a page is ready and the connection allows it, the code of the places on the bottom bar. */
export function preloadMainPages(): () => void {
  const c = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (c?.saveData || /2g/.test(c?.effectiveType ?? "")) return () => undefined;
  const id = window.setTimeout(() => PAGES.forEach(([, load]) => quiet(load())), 4000);
  return () => window.clearTimeout(id);
}
