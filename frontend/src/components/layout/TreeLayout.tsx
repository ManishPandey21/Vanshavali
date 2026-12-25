import { Suspense, useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { Link, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronsUpDown, MoreHorizontal, Search } from "lucide-react";
import { useModules } from "../../api/hooks/home";
import { useTree } from "../../api/hooks/trees";
import { TreeContext, makeTreeCtx, useTreeCtx } from "../../lib/tree-context";
import { NotificationBell, ProposeChangeHost } from "../review/ReviewParts";
import { ErrorAlert, Spinner } from "../ui/feedback";
import { Dialog } from "../ui/Dialog";
import { AccountMenu, BrandMark } from "./AppShell";
import { LanguageToggle } from "./LanguageSwitcher";
import { isCurrent, mainItems, moreGroups, type NavGroup, type NavItem } from "./treeNav";

export function TreeLayout() {
  const { treeId = "" } = useParams();
  const { t } = useTranslation();
  const tree = useTree(treeId);
  const [moreOpen, setMoreOpen] = useState(false);
  const { pathname } = useLocation();
  const ctx = useMemo(() => (tree.data ? makeTreeCtx(tree.data) : null), [tree.data]);
  const modules = useModules(treeId);
  const main = useMemo(() => (ctx ? mainItems(ctx) : []), [ctx]);
  const more = useMemo(() => (ctx ? moreGroups(ctx, modules.data?.used) : []), [ctx, modules.data]);

  if (tree.isLoading) return <Spinner />;
  if (tree.error || !ctx)
    return (
      <div className="mx-auto max-w-xl p-6">
        <ErrorAlert error={tree.error} />
      </div>
    );

  // Four places on the phone's bottom bar; Calendar and Invite head the "More" sheet.
  const bar = main.slice(0, 4);
  const moreCurrent = !bar.some((i) => isCurrent(i, pathname));

  return (
    <TreeContext.Provider value={ctx}>
      <div className="min-h-dvh lg:grid lg:grid-cols-[15.5rem_1fr] print:block!">
        <a href="#main" className="sr-only-focusable absolute left-2 top-2 z-50 rounded bg-white px-3 py-2">
          {t("nav.skipToContent")}
        </a>
        <aside className="no-print hidden border-r border-stone-200 bg-white/70 lg:block">
          <div className="sticky top-0 flex h-dvh flex-col gap-5 overflow-y-auto p-4">
            <BrandMark />
            <Link to="/" className="flex min-h-11 items-center justify-between gap-2 rounded-lg bg-parchment-deep px-3 py-2 hover:bg-haldi-100" aria-label={`${ctx.tree.name}. ${t("nav.switchTree")}`}>
              <span className="truncate font-display text-base font-semibold" title={ctx.tree.name}>
                {ctx.tree.name}
              </span>
              <ChevronsUpDown className="size-4 shrink-0 text-ink-muted" aria-hidden />
            </Link>
            <nav aria-label={t("nav.treeNavigation")} className="flex flex-col gap-1">
              <ul className="space-y-1">
                {main.map((i) => (
                  <li key={i.to}>
                    <SideLink item={i} current={isCurrent(i, pathname)} big />
                  </li>
                ))}
              </ul>
              <div className="mt-3 border-t border-stone-200 pt-3">
                <SideGroup label={t("nav.more")} groups={more.filter((g) => g.id !== "settings")} pathname={pathname} />
                <SideGroup label={t("shell.settings")} groups={more.filter((g) => g.id === "settings")} pathname={pathname} />
              </div>
            </nav>
          </div>
        </aside>

        <div className="min-w-0 pb-24 lg:pb-0">
          <TopBar />
          <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-5 lg:px-8 lg:py-8">
            <Suspense fallback={<Spinner />}>
              <Outlet />
            </Suspense>
          </main>
          <ProposeChangeHost treeId={ctx.tree.id} />
        </div>

        <nav aria-label={t("nav.mobileNavigation")} className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          <ul className="grid grid-cols-5">
            {bar.map((i) => {
              const current = isCurrent(i, pathname);
              return (
                <li key={i.to}>
                  <Link
                    to={i.to}
                    aria-current={current ? "page" : undefined}
                    className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-center text-[13px] leading-tight ${current ? "font-semibold text-kumkum-800" : "text-ink-muted"}`}
                  >
                    <i.icon className="size-6" aria-hidden />
                    {t(i.label)}
                  </Link>
                </li>
              );
            })}
            <li>
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                className={`flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[13px] leading-tight ${moreCurrent ? "font-semibold text-kumkum-800" : "text-ink-muted"}`}
                aria-haspopup="dialog"
                aria-current={moreCurrent ? "true" : undefined}
              >
                <MoreHorizontal className="size-6" aria-hidden />
                {t("nav.more")}
              </button>
            </li>
          </ul>
        </nav>
        <Dialog open={moreOpen} onClose={() => setMoreOpen(false)} title={ctx.tree.name}>
          <nav aria-label={t("nav.treeNavigation")} className="space-y-5">
            <ul className="grid grid-cols-2 gap-2">
              {main.slice(4).map((i) => (
                <li key={i.to}>
                  <Link
                    to={i.to}
                    onClick={() => setMoreOpen(false)}
                    aria-current={isCurrent(i, pathname) ? "page" : undefined}
                    className="flex min-h-14 items-center gap-2 rounded-xl border border-kumkum-200 bg-kumkum-50 px-3 text-base font-semibold text-kumkum-900"
                  >
                    <i.icon className="size-5" aria-hidden />
                    {t(i.label)}
                  </Link>
                </li>
              ))}
            </ul>
            {more.map((g) => (
              <div key={g.id}>
                <h3 className="mb-1 text-base font-semibold text-ink">{t(`shell.group.${g.id}`)}</h3>
                {g.id === "start" && <p className="mb-1 text-sm text-ink-muted">{t("shell.startHint")}</p>}
                <ul>
                  {g.items.map((i) => (
                    <li key={i.to}>
                      <Link
                        to={i.to}
                        onClick={() => setMoreOpen(false)}
                        aria-current={isCurrent(i, pathname) ? "page" : undefined}
                        className="flex min-h-12 items-center gap-3 rounded-lg px-2 py-2 hover:bg-parchment-deep aria-[current=page]:bg-kumkum-100"
                      >
                        <i.icon className="size-5 shrink-0 text-kumkum-700" aria-hidden />
                        <span>
                          <span className="block text-base leading-snug font-medium">{t(i.label)}</span>
                          {i.hint && <span className="block text-sm leading-snug text-ink-muted">{t(i.hint)}</span>}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <Link to="/" className="inline-flex min-h-11 items-center text-base text-kumkum-800 underline" onClick={() => setMoreOpen(false)}>
              {t("nav.switchTree")}
            </Link>
          </nav>
        </Dialog>
      </div>
    </TreeContext.Provider>
  );
}

function SideLink({ item, current, big = false }: { item: NavItem; current: boolean; big?: boolean }) {
  const { t } = useTranslation();
  return (
    <Link
      to={item.to}
      aria-current={current ? "page" : undefined}
      className={`flex items-center gap-3 rounded-lg px-3 ${big ? "min-h-11 text-base" : "min-h-10 text-[15px]"} ${current ? "bg-kumkum-100 font-semibold text-kumkum-900" : "text-ink hover:bg-parchment-deep"}`}
    >
      <item.icon className="size-5 shrink-0" aria-hidden />
      {t(item.label)}
    </Link>
  );
}

/** A closed drawer of the less-used pages; open while the reader is on one of them. */
function SideGroup({ label, groups, pathname }: { label: string; groups: NavGroup[]; pathname: string }) {
  const { t } = useTranslation();
  const inside = groups.some((g) => g.items.some((i) => isCurrent(i, pathname)));
  const [open, setOpen] = useState(inside);
  useEffect(() => {
    if (inside) setOpen(true);
  }, [inside]);
  const id = useId();
  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-base font-medium text-ink hover:bg-parchment-deep">
        {label}
        <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div id={id} className="space-y-3 pt-1 pb-2">
          {groups.map((g) => (
            <div key={g.id}>
              {groups.length > 1 && <p className="px-3 pb-0.5 text-sm font-semibold text-ink-muted">{t(`shell.group.${g.id}`)}</p>}
              <ul>
                {g.items.map((i) => (
                  <li key={i.to}>
                    <SideLink item={i} current={isCurrent(i, pathname)} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Search, notifications, language and account, always in the same place. Never scrolls sideways. */
function TopBar() {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const navigate = useNavigate();
  const id = useId();
  const [q, setQ] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    navigate(`/t/${treeId}/search${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`);
  };
  return (
    <header className="no-print sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 lg:px-8">
        <div className="lg:hidden">
          <BrandMark compact />
        </div>
        <form role="search" onSubmit={submit} className="relative hidden w-full max-w-md lg:block">
          <label htmlFor={id} className="sr-only">
            {t("shell.search")}
          </label>
          <Search className="pointer-events-none absolute top-3.5 left-3 size-4 text-ink-muted" aria-hidden />
          <input id={id} type="search" className="input !pl-9" placeholder={t("shell.search")} value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        <div className="flex items-center gap-1">
          <Link to={`/t/${treeId}/search`} className="grid size-11 place-items-center rounded-full hover:bg-parchment-deep lg:hidden" aria-label={t("nav.search")}>
            <Search className="size-6" aria-hidden />
          </Link>
          <NotificationBell treeId={treeId} />
          <LanguageToggle className="shrink-0" />
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}
