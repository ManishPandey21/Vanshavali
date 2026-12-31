import { Suspense, useEffect, useId, useMemo, useState } from "react";
import { Link, Outlet, useLocation, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronsUpDown, ExternalLink, MoreHorizontal, Search, Sparkles } from "lucide-react";
import { horaAppUrl } from "../../pages/public/hora";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { useModules } from "../../api/hooks/home";
import { useTree } from "../../api/hooks/trees";
import { preloadMainPages } from "../../lib/preload";
import { TreeContext, makeTreeCtx } from "../../lib/tree-context";
import { NotificationBell, ProposeChangeHost } from "../review/ReviewParts";
import { ButtonLink } from "../ui/Button";
import { ErrorAlert, PageSkeleton } from "../ui/feedback";
import { HeaderSearch } from "../search/HeaderSearch";
import { Dialog } from "../ui/Dialog";
import { AccountMenu } from "./AppShell";
import { BrandMark } from "./BrandMark";
import { LanguageToggle } from "./LanguageSwitcher";
import { frameItems, isCurrent, mainItems, moreGroups, type NavGroup, type NavItem } from "./treeNav";

/**
 * The frame of every page of a tree. It is drawn at once, with the pages everybody has, and filled in
 * when the tree and the reader's permissions arrive (audit item 62): a slow phone shows a header, a
 * menu and the shape of the page instead of a blank screen.
 */
export function TreeLayout() {
  const { treeId = "" } = useParams();
  const { t } = useTranslation();
  const tree = useTree(treeId);
  const { pathname } = useLocation();
  const ctx = useMemo(() => (tree.data ? makeTreeCtx(tree.data) : null), [tree.data]);
  const modules = useModules(treeId);
  const main = useMemo(() => (ctx ? mainItems(ctx) : frameItems(treeId)), [ctx, treeId]);
  const ready = !!ctx;
  useEffect(() => (ready ? preloadMainPages() : undefined), [ready]);
  const more = useMemo(() => (ctx ? moreGroups(ctx, modules.data?.used) : []), [ctx, modules.data]);

  if (tree.error && !ctx)
    return (
      <div className="min-h-dvh">
        <header className="border-b border-stone-200 bg-white px-4 py-2">
          <BrandMark />
        </header>
        <main id="main" className="mx-auto max-w-xl space-y-4 p-6">
          <h1 className="font-display text-2xl font-bold">{t("hm.treeNotOpen")}</h1>
          <ErrorAlert error={tree.error} />
          <ButtonLink variant="secondary" to="/">
            {t("shell.myTrees")}
          </ButtonLink>
        </main>
      </div>
    );

  const page = (
    <Suspense fallback={<PageSkeleton kind={skeletonFor(pathname)} />}>
      <ErrorBoundary place={pathname}>
        <Outlet />
      </ErrorBoundary>
    </Suspense>
  );
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15.5rem_1fr] print:block!">
      <a href="#main" className="sr-only-focusable absolute left-2 top-2 z-50 rounded bg-white px-3 py-2">
        {t("nav.skipToContent")}
      </a>
      <aside className="no-print hidden border-r border-stone-200 bg-white/70 lg:block">
        <div className="sticky top-0 flex h-dvh flex-col gap-5 overflow-y-auto p-4">
          <BrandMark />
          {ctx ? (
            <Link to="/" className="flex min-h-11 items-center justify-between gap-2 rounded-lg bg-parchment-deep px-3 py-2 hover:bg-haldi-100" aria-label={`${ctx.tree.name}. ${t("nav.switchTree")}`}>
              <span className="truncate font-display text-base font-semibold" title={ctx.tree.name}>
                {ctx.tree.name}
              </span>
              <ChevronsUpDown className="size-4 shrink-0 text-ink-muted" aria-hidden />
            </Link>
          ) : (
            <div className="skeleton h-11" aria-hidden />
          )}
          <nav aria-label={t("nav.treeNavigation")} className="flex flex-col gap-1">
            <ul className="space-y-1">
              {main.map((i) => (
                <li key={i.to}>
                  <SideLink item={i} current={isCurrent(i, pathname)} />
                </li>
              ))}
            </ul>
            <div className="mt-3 border-t border-stone-200 pt-3">
              {more.map((g) => (
                <SideGroup key={g.id} group={g} pathname={pathname} />
              ))}
            </div>
            <HoraLink className="mt-3 border-t border-stone-200 pt-3" />
          </nav>
        </div>
      </aside>

      <div className="min-w-0 pb-24 lg:pb-0 short:pb-16">
        {/* suggestions in the header say "son of …", which needs the tree */}
        <TreeContext.Provider value={ctx}>
          <TopBar treeId={treeId} />
        </TreeContext.Provider>
        <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-5 lg:px-8 lg:py-8">
          {ctx ? <TreeContext.Provider value={ctx}>{page}</TreeContext.Provider> : <PageSkeleton kind={skeletonFor(pathname)} />}
        </main>
        {ctx && (
          <TreeContext.Provider value={ctx}>
            <ProposeChangeHost treeId={ctx.tree.id} />
          </TreeContext.Provider>
        )}
      </div>

      <PhoneBar main={main} more={more} pathname={pathname} name={ctx?.tree.name ?? t("nav.more")} />
    </div>
  );
}

/** The shape shown while a page loads: rows for lists, one big block for charts. */
function skeletonFor(pathname: string): "cards" | "list" | "chart" {
  const section = pathname.split("/")[3] ?? "";
  if (/^(tree|visualizations|relationship)$/.test(section)) return "chart";
  return /^(people|calendar|events|search|duplicates|review|documents|sources|admin|questions|reminders)$/.test(section) ? "list" : "cards";
}

const BAR = "flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 py-1.5 bar-label text-center text-xs leading-tight short:min-h-11 short:flex-row short:gap-1.5 short:py-0";

/** Four places and "More" at the thumb. On a phone held sideways it is one slim line (audit polish). */
function PhoneBar({ main, more, pathname, name }: { main: NavItem[]; more: NavGroup[]; pathname: string; name: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  // Calendar and Invite head the "More" sheet
  const bar = main.slice(0, 4);
  const moreCurrent = !bar.some((i) => isCurrent(i, pathname));
  const close = () => setOpen(false);
  return (
    <>
      <nav aria-label={t("nav.mobileNavigation")} className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        <ul className="grid grid-cols-5">
          {bar.map((i) => {
            const current = isCurrent(i, pathname);
            return (
              <li key={i.to} className="min-w-0">
                <Link to={i.to} aria-current={current ? "page" : undefined} className={`${BAR} ${current ? "font-semibold text-kumkum-800" : "text-ink-muted"}`}>
                  <i.icon className="size-6 shrink-0 short:size-5" aria-hidden />
                  <span className="max-w-full [overflow-wrap:anywhere]">{t(i.label)}</span>
                </Link>
              </li>
            );
          })}
          <li className="min-w-0">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className={`${BAR} ${moreCurrent ? "font-semibold text-kumkum-800" : "text-ink-muted"}`}
              aria-haspopup="dialog"
              aria-current={moreCurrent ? "true" : undefined}
            >
              <MoreHorizontal className="size-6 shrink-0 short:size-5" aria-hidden />
              {t("nav.more")}
            </button>
          </li>
        </ul>
      </nav>
      <Dialog open={open} onClose={close} title={name}>
        <nav aria-label={t("nav.treeNavigation")} className="space-y-5">
          <ul className="grid grid-cols-2 gap-2">
            {main.slice(4).map((i) => (
              <li key={i.to} className="min-w-0">
                <Link
                  to={i.to}
                  onClick={close}
                  aria-current={isCurrent(i, pathname) ? "page" : undefined}
                  className="flex min-h-14 items-center gap-2 rounded-xl border border-kumkum-200 bg-kumkum-50 px-3 text-base font-semibold text-kumkum-900 aria-[current=page]:bg-kumkum-100"
                >
                  <i.icon className="size-5 shrink-0" aria-hidden />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{t(i.label)}</span>
                </Link>
              </li>
            ))}
          </ul>
          {more.map((g) =>
            // what a family uses is open; what one person does now and then is one tap further
            g.id === "admin" || g.id === "start" ? (
              <details key={g.id} className="group rounded-xl border border-stone-200" open={g.items.some((i) => isCurrent(i, pathname))}>
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-3 text-base font-semibold [&::-webkit-details-marker]:hidden">
                  {t(`shell.group.${g.id}`)}
                  <ChevronDown className="size-5 shrink-0 text-ink-muted group-open:rotate-180" aria-hidden />
                </summary>
                {g.id === "start" && <p className="px-3 pb-1 text-base text-ink-muted">{t("shell.startHint")}</p>}
                <SheetList items={g.items} pathname={pathname} onPick={close} />
              </details>
            ) : (
              <section key={g.id} aria-labelledby={`more-${g.id}`}>
                <h3 id={`more-${g.id}`} className="mb-1 text-lg font-semibold text-ink">
                  {t(`shell.group.${g.id}`)}
                </h3>
                <SheetList items={g.items} pathname={pathname} onPick={close} />
              </section>
            ),
          )}
          <HoraLink />
          <Link to="/" className="inline-flex min-h-11 items-center text-base text-kumkum-800 underline" onClick={close}>
            {t("nav.switchTree")}
          </Link>
        </nav>
      </Dialog>
    </>
  );
}

function SheetList({ items, pathname, onPick }: { items: NavItem[]; pathname: string; onPick: () => void }) {
  const { t } = useTranslation();
  return (
    <ul>
      {items.map((i) => (
        <li key={i.to}>
          <Link to={i.to} onClick={onPick} aria-current={isCurrent(i, pathname) ? "page" : undefined} className="flex min-h-12 items-center gap-3 rounded-lg px-2 py-2 hover:bg-parchment-deep aria-[current=page]:bg-kumkum-100">
            <i.icon className="size-5 shrink-0 text-kumkum-700" aria-hidden />
            <span className="min-w-0">
              <span className="block text-base leading-snug font-medium">{t(i.label)}</span>
              {i.hint && <span className="block text-sm leading-snug text-ink-muted">{t(i.hint)}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function SideLink({ item, current }: { item: NavItem; current: boolean }) {
  const { t } = useTranslation();
  return (
    <Link
      to={item.to}
      aria-current={current ? "page" : undefined}
      className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-base leading-snug ${current ? "bg-kumkum-100 font-semibold text-kumkum-900" : "text-ink hover:bg-parchment-deep"}`}
    >
      <item.icon className="size-5 shrink-0" aria-hidden />
      <span className="min-w-0">{t(item.label)}</span>
    </Link>
  );
}

/**
 * Hora (Jyotish Kundli), the companion chart-casting app, in a new tab. The address is the same
 * build setting as the Jyotish page's button (VITE_HORA_URL); nothing from the tree is added to it.
 */
function HoraLink({ className = "" }: { className?: string }) {
  const { t } = useTranslation();
  const href = horaAppUrl();
  if (!href) return null;
  return (
    <div className={className}>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-base leading-snug text-ink hover:bg-parchment-deep"
      >
        <Sparkles className="size-5 shrink-0" aria-hidden />
        <span className="min-w-0">{t("nav.jyotishKundli")}</span>
        <ExternalLink className="ml-auto size-4 shrink-0 text-ink-muted" aria-hidden />
        <span className="sr-only">{t("common.opensInNewTab")}</span>
      </a>
    </div>
  );
}

/** One group of the less-used pages, closed until wanted; open while the reader is on one of them. */
function SideGroup({ group, pathname }: { group: NavGroup; pathname: string }) {
  const { t } = useTranslation();
  const inside = group.items.some((i) => isCurrent(i, pathname));
  const [open, setOpen] = useState(inside);
  useEffect(() => {
    if (inside) setOpen(true);
  }, [inside]);
  const id = useId();
  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-base font-medium text-ink hover:bg-parchment-deep">
        {t(`shell.group.${group.id}`)}
        <ChevronDown className={`size-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <ul id={id} className="pb-2">
          {group.items.map((i) => (
            <li key={i.to}>
              <SideLink item={i} current={isCurrent(i, pathname)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Search, notifications, language and account, always in the same place. Never scrolls sideways. */
function TopBar({ treeId }: { treeId: string }) {
  const { t } = useTranslation();
  return (
    <header className="no-print sticky top-0 z-30 border-b short:static border-stone-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl short:h-12 items-center justify-between gap-2 px-4 max-[359px]:px-2 lg:px-8">
        <div className="lg:hidden">
          <BrandMark compact />
        </div>
        <HeaderSearch treeId={treeId} className="hidden w-full max-w-md lg:block" />
        <div className="flex items-center gap-1 max-[359px]:gap-0">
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
