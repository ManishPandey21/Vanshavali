import { Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";

export function JyotishLink() {
  const { i18n } = useTranslation();
  return (
    <a href="/jyotish" className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-current/20 px-2.5 py-2 text-sm font-semibold text-kumkum-800 hover:bg-kumkum-50">
      <Sparkles className="size-4" aria-hidden />
      {i18n.language.startsWith("hi") ? "ज्योतिष कुंडली" : "Jyotish Kundali"}
    </a>
  );
}
