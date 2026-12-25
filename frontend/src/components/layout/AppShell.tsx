import { useEffect, useId, useRef, useState } from "react";
import { Link, Outlet, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LogOut, TreePine, UserCircle } from "lucide-react";
import { useLogout, useMe } from "../../api/hooks/auth";
import { initials } from "../person/PersonAvatar";
import { LanguageToggle } from "./LanguageSwitcher";
import { TextSizeControl } from "./TextSizeControl";

export function BrandMark({ to = "/", compact = false }: { to?: string; compact?: boolean }) {
  const { t, i18n } = useTranslation();
  return (
    <Link to={to} className="flex min-h-11 items-center gap-2 rounded-md" aria-label={compact ? t("app.name") : undefined}>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-kumkum-700 text-white shadow-sm">
        <TreePine className="size-5" aria-hidden />
      </span>
      <span className={`leading-tight ${compact ? "max-[379px]:hidden" : ""}`}>
        <span className="block font-display text-lg font-bold text-kumkum-900">{t("app.name")}</span>
        {!compact && !i18n.language.startsWith("hi") && (
          <span className="font-indic-system block text-xs text-ink-muted" lang="hi">
            वंशावली
          </span>
        )}
      </span>
    </Link>
  );
}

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
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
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
  if (!me.data) return null;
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
        <Outlet />
      </main>
    </div>
  );
}
