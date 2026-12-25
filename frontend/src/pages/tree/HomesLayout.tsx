import { Suspense } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useTreeCtx } from "../../lib/tree-context";
import { PageSkeleton } from "../../components/ui/feedback";

const TABS = [
  ["households", "nav.households"],
  ["branches", "nav.branches"],
  ["joint-family", "nav.jointFamily"],
] as const;

/**
 * Who lives together, the sides of the family, and both at once: one place in the menu with three
 * tabs (audit item 51). Each tab keeps the address it always had, so old links go on working.
 */
export function HomesLayout() {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const { pathname } = useLocation();
  return (
    <div>
      <nav aria-label={t("hm.homes.title")} className="no-scrollbar -mx-4 mb-5 overflow-x-auto border-b border-stone-300 px-4 sm:mx-0 sm:px-0">
        <ul className="flex gap-1">
          {TABS.map(([path, label]) => {
            const to = `/t/${treeId}/${path}`;
            const current = pathname === to;
            return (
              <li key={path} className="shrink-0">
                <Link
                  to={to}
                  aria-current={current ? "page" : undefined}
                  className={`-mb-px flex min-h-11 items-center border-b-2 px-3 text-base font-medium ${current ? "border-kumkum-700 text-kumkum-800" : "border-transparent text-ink-muted hover:text-ink"}`}
                >
                  {t(label)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <Suspense fallback={<PageSkeleton />}>
        <Outlet />
      </Suspense>
    </div>
  );
}
