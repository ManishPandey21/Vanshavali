import { Suspense, useEffect, useId, useRef, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { useTranslation } from "react-i18next";
import { CircleHelp, Database, LogOut, TreePine, UserCircle } from "lucide-react";
import { useLogout, useMe } from "../../api/hooks/auth";
import { PageSkeleton } from "../ui/feedback";
import { initials } from "../person/PersonAvatar";
import { BrandMark } from "./BrandMark";
import { LanguageToggle } from "./LanguageSwitcher";
import { TextSizeControl } from "./TextSizeControl";

export { BrandMark };

/** The signed-in person's own menu: account and sign out behind one round button. */
export function AccountMenu() {
  const { t } = useTranslation();
  const me = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: Event) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("focusin", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("focusin", onDown);
    };
  }, [open]);
  const signOut = async () => {
    const done = await logout.mutateAsync().then(
      () => true,
      () => false,
    );
    // not a mutate() callback: this menu is gone as soon as there is no signed-in person
    navigate("/login", { replace: true, state: done ? { signedOut: true } : null });
  };
  // the place of the button is kept while the server says who is reading
  if (!me.data) return me.isLoading ? <span aria-hidden className="grid size-11 place-items-center"><span className="skeleton size-9 rounded-full!" /></span> : null;
  const row = "flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-base hover:bg-parchment-deep";
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={t("shell.account", { name: me.data.display_name })}
        onClick={() => setOpen(!open)}
        className="grid size-11 place-items-center rounded-full hover:bg-parchment-deep"
      >
        <span aria-hidden className="grid size-9 place-items-center rounded-full bg-kumkum-100 text-sm font-semibold text-kumkum-900">
          {initials(me.data.display_name)}
        </span>
      </button>
      {open && (
        <div id={id} className="absolute right-0 z-50 mt-2 w-64 rounded-xl border border-stone-200 bg-white p-2 shadow-lg">
          <p className="truncate px-3 py-1.5 text-base font-semibold">{me.data.display_name}</p>
          <Link to="/account" className={row} onClick={() => setOpen(false)}>
            <UserCircle className="size-5" aria-hidden /> {t("shell.myAccount")}
          </Link>
          <Link to="/" className={row} onClick={() => setOpen(false)}>
            <TreePine className="size-5" aria-hidden /> {t("shell.myTrees")}
          </Link>
          {me.data.platform_capabilities?.includes("system.read") && (
            <Link to="/admin" className={row} onClick={() => setOpen(false)}>
              <Database className="size-5" aria-hidden /> {t("sysadmin.area")}
            </Link>
          )}
          <Link to="/guides" className={row} onClick={() => setOpen(false)}>
            <CircleHelp className="size-5" aria-hidden /> {t("shell.help")}
          </Link>
          <TextSizeControl />
          <button type="button" className={`${row} text-kumkum-800`} onClick={() => void signOut()}>
            <LogOut className="size-5" aria-hidden /> {t("auth.logout")}
          </button>
        </div>
      )}
    </div>
  );
}

/** Top-level chrome for non-tree pages (tree list, account). */
export function AppShell() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only-focusable absolute left-2 top-2 z-50 rounded bg-white px-3 py-2">
        {t("nav.skipToContent")}
      </a>
      <header className="border-b border-stone-200 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2">
          <BrandMark />
          <div className="flex items-center gap-1">
            <LanguageToggle />
            <AccountMenu />
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6">
        <Suspense fallback={<PageSkeleton />}>
          <ErrorBoundary place={pathname}>
            <Outlet />
          </ErrorBoundary>
        </Suspense>
      </main>
    </div>
  );
}
