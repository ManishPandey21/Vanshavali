import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Heart } from "lucide-react";

/**
 * The "Donate" button that floats in the bottom-right corner of every page and leads to /support.
 * It is not drawn on /support itself, nor over the tables of the system administration area (ADR-0057). Inside a tree on a phone it sits above the bottom menu bar.
 * It never takes a payment: /support offers a hosted checkout only when one is configured.
 */
export function FloatingDonate() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  if (pathname === "/support" || /^\/admin(\/|$)/.test(pathname)) return null;
  const inTree = pathname.startsWith("/t/");
  const place = inTree
    ? "bottom-[calc(4.5rem+env(safe-area-inset-bottom))] short:bottom-[calc(3.25rem+env(safe-area-inset-bottom))] lg:bottom-6"
    : "bottom-[max(1rem,env(safe-area-inset-bottom))] sm:bottom-6";
  return (
    <Link
      to="/support"
      data-testid="floating-donate"
      className={`no-print fixed right-4 z-30 inline-flex min-h-12 min-w-12 items-center justify-center gap-2 rounded-full bg-kumkum-700 px-3 text-base font-semibold text-white shadow-lg ring-1 ring-white/40 hover:bg-kumkum-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kumkum-800 sm:right-6 sm:px-4 ${place}`}
    >
      <Heart className="size-5 shrink-0" aria-hidden />
      <span className="max-sm:sr-only">{t("landing.support.donate")}</span>
    </Link>
  );
}
