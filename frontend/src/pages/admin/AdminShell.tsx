import { Suspense, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Eye, History, Menu, Table2, User } from "lucide-react";
import { ApiError } from "../../api/client";
import { useLogout, useMe } from "../../api/hooks/auth";
import { useSystemSession } from "../../api/hooks/sysadmin";
import { AccountMenu } from "../../components/layout/AppShell";
import { LanguageToggle } from "../../components/layout/LanguageSwitcher";
import { Button, buttonClass } from "../../components/ui/Button";
import { ErrorBoundary } from "../../components/ui/ErrorBoundary";
import { ErrorAlert, PageSkeleton } from "../../components/ui/feedback";
import { NotFoundPage } from "../public/NotFoundPage";

/** Only screens that exist are listed; the rest of ADR-0057 adds its own line when it is built. */
const SCREENS = [
  { to: "/admin/data", label: "sysadmin.data", icon: Table2 },
  { to: "/admin/accounts", label: "sysadmin.accounts.title", icon: User },
  { to: "/admin/activity", label: "sysadmin.activity.title", icon: History },
] as const;

/** The area opens only after a recent sign-in with password and authenticator code (ADR-0057 §2). */
function ConfirmItIsYou() {
  const { t } = useTranslation();
  const me = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const ready = me.data?.mfa_enabled !== false;
  const again = async () => {
    await logout.mutateAsync().catch(() => undefined);
    navigate(`/login?next=${encodeURIComponent(pathname + search)}`, { replace: true });
  };
  return (
    <div className="mx-auto mt-8 max-w-md rounded-xl border border-stone-200 bg-white p-6 sm:mt-16 sm:p-7">
      <h1 className="font-display text-2xl font-semibold">{t(ready ? "sysadmin.confirm.title" : "sysadmin.confirm.setUp")}</h1>
      <p className="mt-2">{t(ready ? "sysadmin.confirm.body" : "sysadmin.confirm.setUpBody")}</p>
      {ready && <p className="mt-2 text-ink-muted">{t("sysadmin.confirm.after")}</p>}
      {ready ? (
        <Button className="mt-5 w-full" loading={logout.isPending} onClick={() => void again()}>
          {t("sysadmin.confirm.again")}
        </Button>
      ) : (
        <Link to="/account" className={buttonClass("primary", "md", "mt-5 w-full")}>
          {t("sysadmin.confirm.setUpButton")}
        </Link>
      )}
      <Link to="/" className={buttonClass("ghost", "md", "mt-2 w-full")}>
        {t("sysadmin.back")}
      </Link>
    </div>
  );
}

/** What went wrong on a screen of this area; the 12 hours may end while it is open. */
export function AdminError({ error }: { error: unknown }) {
  return error instanceof ApiError && error.code === "admin_mfa_required" ? <ConfirmItIsYou /> : <ErrorAlert error={error} />;
}

/** The frame of the view-only system administration area. The server checks every request itself. */
export function AdminShell() {
  const { t } = useTranslation();
  const session = useSystemSession();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  // whoever may not come in learns nothing, not even that there is such an area
  if (session.error instanceof ApiError && session.error.status === 404) return <NotFoundPage />;
  if (session.isPending) return <div className="mx-auto max-w-6xl px-4 py-6"><PageSkeleton /></div>;

  const here = SCREENS.find((s) => pathname.startsWith(s.to)) ?? SCREENS[0];
  const item = "flex min-h-11 items-center gap-2.5 rounded-lg px-2.5 py-2";
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[14.5rem_minmax(0,1fr)]">
      <a href="#main" className="sr-only-focusable absolute left-2 top-2 z-50 rounded bg-white px-3 py-2">
        {t("nav.skipToContent")}
      </a>
      <div id="admin-menu" className={`${open ? "" : "max-md:hidden"} bg-cocoa px-3 py-4 text-parchment`}>
        <nav aria-labelledby="admin-area" className="[&_:focus-visible]:outline-haldi-300">
          <p id="admin-area" className="px-2.5 pb-4 pt-1 font-semibold">
            {t("sysadmin.area")}
          </p>
          <ul className="space-y-0.5">
            {SCREENS.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <NavLink to={to} className={({ isActive }) => `${item} ${isActive ? "bg-parchment font-semibold text-kumkum-800" : "hover:bg-cocoa-soft"}`}>
                  <Icon className="size-5 shrink-0" aria-hidden />
                  {t(label)}
                </NavLink>
              </li>
            ))}
          </ul>
          <Link to="/" className={`${item} mt-6 hover:bg-cocoa-soft`}>
            <ArrowLeft className="size-5 shrink-0" aria-hidden />
            {t("sysadmin.back")}
          </Link>
        </nav>
      </div>
      <div className="min-w-0">
        <header className="flex min-h-14 flex-wrap items-center gap-x-3 border-b border-stone-200 bg-white/80 px-4 py-1 md:px-8">
          <button type="button" aria-expanded={open} aria-controls="admin-menu" onClick={() => setOpen(!open)} className="inline-flex min-h-11 items-center gap-2 font-semibold md:hidden">
            <Menu className="size-5" aria-hidden />
            <span className="sr-only">{t("sysadmin.menu")}: </span>
            {t(here.label)}
          </button>
          <p className="inline-flex items-center gap-1.5 font-semibold max-md:order-last max-md:w-full max-md:pb-1.5 max-md:text-sm">
            <Eye className="size-5 max-md:size-4" aria-hidden />
            {t("sysadmin.viewOnly")}
          </p>
          <div className="ml-auto flex items-center gap-1">
            <LanguageToggle />
            <AccountMenu />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="max-w-7xl px-4 pb-16 pt-5 md:px-8 md:pt-7">
          {session.error ? (
            <AdminError error={session.error} />
          ) : (
            <Suspense fallback={<PageSkeleton />}>
              <ErrorBoundary place={pathname}>
                <Outlet />
              </ErrorBoundary>
            </Suspense>
          )}
        </main>
      </div>
    </div>
  );
}
