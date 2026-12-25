import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { TreePine } from "lucide-react";

export function BrandMark({ to = "/", compact = false }: { to?: string; compact?: boolean }) {
  const { t, i18n } = useTranslation();
  return (
    <Link to={to} className="flex min-h-11 items-center gap-2 rounded-md" aria-label={compact ? t("app.name") : undefined}>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-kumkum-700 text-white shadow-sm">
        <TreePine className="size-5" aria-hidden />
      </span>
      <span className={`leading-tight ${compact ? "brand-word max-[379px]:hidden" : ""}`}>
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
