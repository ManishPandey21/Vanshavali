import { useEffect } from "react";

/**
 * Faces for scripts the app itself is not written in (relationship words, ADR-0026). Their style
 * sheets load only when such a word is on the page, so the first load does not grow; like every
 * other font they are self-hosted.
 */
const FACES: Record<string, () => Promise<unknown>> = {
  gu: () => Promise.all([import("@fontsource/noto-sans-gujarati/400.css"), import("@fontsource/noto-sans-gujarati/700.css")]),
  bn: () => Promise.all([import("@fontsource/noto-sans-bengali/400.css"), import("@fontsource/noto-sans-bengali/700.css")]),
  te: () => Promise.all([import("@fontsource/noto-sans-telugu/400.css"), import("@fontsource/noto-sans-telugu/700.css")]),
};

/** Loads the face for a word's language, if it needs one; the system's own font is used until then. */
export function useScriptFont(lang: string | null | undefined) {
  useEffect(() => {
    if (lang) FACES[lang]?.().catch(() => undefined);
  }, [lang]);
}
