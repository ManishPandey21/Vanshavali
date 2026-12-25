import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { TreePine } from "lucide-react";

export function BrandMark({ to = "/", compact = false }: { to?: string; compact?: boolean }) {
  const { t, i18n } = useTranslation();
  return (
    <Link to={to} className="flex min-h-11 min-w-0 items-center gap-2 rounded-md" aria-label={compact ? t("app.name") : undefined}>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-kumkum-700 text-white shadow-sm">
        <TreePine className="size-5" aria-hidden />
      </span>
      <span className={`min-w-0 leading-tight ${compact ? "brand-word max-[379px]:hidden" : ""}`}>
        <span className="block font-display text-[min(1.125rem,6.2vw)] font-bold text-kumkum-900">{t("app.name")}</span>
        {!compact && !i18n.language.startsWith("hi") && (
          <span className="font-indic-system block text-xs text-ink-muted" lang="hi">
            वंशावली
          </span>
        )}
      </span>
    </Link>
  );
}
