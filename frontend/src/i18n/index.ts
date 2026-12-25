import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import type { ServerWords } from "./serverErrors.en";

export const SUPPORTED_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी" },
] as const;

export type UiLanguage = (typeof SUPPORTED_LANGUAGES)[number]["code"];

const STORAGE_KEY = "vsh_lang";

export function storedLanguage(): UiLanguage | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === "en" || v === "hi" ? v : null;
  } catch {
    return null;
  }
}

export function rememberLanguage(lang: string) {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* storage may be unavailable (private mode) */
  }
}

export function normalizeLanguage(lang: string | null | undefined): UiLanguage {
  return lang && lang.toLowerCase().startsWith("hi") ? "hi" : "en";
}

function initialLanguage(): UiLanguage {
  const stored = storedLanguage();
  if (stored) return stored;
  if (typeof navigator !== "undefined") return normalizeLanguage(navigator.language);
  return "en";
}

/** Each language is its own chunk, fetched only when it is used (UX audit D3). */
const LOCALES: Record<UiLanguage, () => Promise<{ default: object }>> = {
  en: () => import("./locales/en.json"),
  hi: () => import("./locales/hi.json"),
};

/** What the server may refuse, in the reader's words (audit item 8); travels with its language. */
const SERVER_WORDS: Record<UiLanguage, () => Promise<{ default: ServerWords }>> = {
  en: () => import("./serverErrors.en"),
  hi: () => import("./serverErrors.hi"),
};
const serverWordsByLanguage: Partial<Record<UiLanguage, ServerWords>> = {};
export function serverWords(lang: string): ServerWords | undefined {
  return serverWordsByLanguage[normalizeLanguage(lang)];
}

/** Resolves once the first language has loaded; main.tsx renders after it. */
export const i18nReady = i18n
  .use({
    type: "backend" as const,
    read(language: string, _ns: string, done: (err: unknown, data: object | null) => void) {
      const lang = normalizeLanguage(language);
      // Without the error wording the page still works, so its failure never blocks the language.
      const words = SERVER_WORDS[lang]().then(
        (m) => void (serverWordsByLanguage[lang] = m.default),
        () => undefined,
      );
      Promise.all([LOCALES[lang](), words]).then(
        ([m]) => done(null, m.default),
        (e: unknown) => done(e, null),
      );
    },
  })
  .use(initReactI18next)
  .init({
    lng: initialLanguage(),
    supportedLngs: SUPPORTED_LANGUAGES.map((l) => l.code),
    // The two files have identical keys (locales.test.ts), so a second language is never needed.
    fallbackLng: false,
    load: "languageOnly",
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
    returnNull: false,
  });

function syncDocumentLang(lng: string) {
  if (typeof document !== "undefined") document.documentElement.lang = lng;
}
syncDocumentLang(i18n.language);
i18n.on("languageChanged", syncDocumentLang);

export default i18n;
