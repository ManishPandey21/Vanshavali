import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Languages } from "lucide-react";
import { useMe, useUpdateProfile } from "../../api/hooks/auth";
import { SUPPORTED_LANGUAGES, rememberLanguage } from "../../i18n";

/** Changes the UI language; for signed-in users the choice is saved to the profile (PATCH /auth/me). */
function useChangeLanguage() {
  const { i18n } = useTranslation();
  const me = useMe();
  const update = useUpdateProfile();
  const qc = useQueryClient();
  return async (lang: string) => {
    rememberLanguage(lang);
    await i18n.changeLanguage(lang);
    if (me.data && me.data.preferred_language !== lang) update.mutate({ preferred_language: lang }, { onSuccess: () => void qc.invalidateQueries() }); // calendar and reminder names are written by the server
  };
}

export function LanguageSwitcher({ className = "" }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const change = useChangeLanguage();
  return (
    <div className={`flex items-center gap-1.5 ${className}`}>
      <Languages className="size-4 text-ink-muted" aria-hidden />
      <label htmlFor={id} className="sr-only">
        {t("nav.language")}
      </label>
      <select
        id={id}
        value={i18n.language.startsWith("hi") ? "hi" : "en"}
        onChange={(e) => void change(e.target.value)}
        className="rounded-md border border-stone-500 bg-white px-2 py-1 text-base min-h-11"
      >
        {SUPPORTED_LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} lang={l.code}>
            {l.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** One tap between the two languages, for narrow headers where the drop-down does not fit. */
export function LanguageToggle({ className = "" }: { className?: string }) {
  const { i18n } = useTranslation();
  const change = useChangeLanguage();
  const other = SUPPORTED_LANGUAGES.find((l) => !i18n.language.startsWith(l.code))!;
  return (
    <button type="button" lang={other.code} onClick={() => void change(other.code)} className={`inline-flex min-h-11 items-center rounded px-2 text-base font-medium text-ink hover:bg-parchment-deep ${other.code === "hi" ? "font-indic-system" : ""} ${className}`}>
      {other.label}
    </button>
  );
}
