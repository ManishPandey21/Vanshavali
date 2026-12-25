import { useTranslation } from "react-i18next";
import { ChevronDown, Leaf } from "lucide-react";
import type { TreeDraft } from "../../lib/treeDraft";

const ROWS: (keyof TreeDraft)[][] = [["grandfather"], ["father", "mother"], ["self"]];

/**
 * "Your 4 relatives are ready to save": the family sketched on the home page, shown again on the
 * register page so people see what the account is for (UX audit A6). One line, so the first field of
 * the form stays near the top of a phone (audit item 22); tapping it unfolds the little tree.
 */
export function DraftReady({ draft }: { draft: TreeDraft }) {
  const { t } = useTranslation();
  const rows = ROWS.map((row) => row.filter((k) => draft[k].trim())).filter((row) => row.length);
  const count = rows.flat().length;
  return (
    <details className="group mb-4 rounded-lg border border-leaf-700/40 bg-leaf-50 text-leaf-700">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 text-base font-semibold [&::-webkit-details-marker]:hidden">
        <Leaf className="size-5 shrink-0" aria-hidden />
        <span className="flex-1">{t("auth.draftReady", { count })}</span>
        <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="px-4 pb-4 text-ink">
        <ol className="mt-1 flex flex-col items-center" aria-label={t("landing.plant.previewLabel")}>
          {rows.map((row, i) => (
            <li key={row[0]} className="flex w-full flex-col items-center">
              {i > 0 && <span className="h-4 w-0.5 bg-leaf-700/40" aria-hidden />}
              <span className="flex max-w-full flex-wrap justify-center gap-2">
                {row.map((k) => (
                  <span key={k} className="max-w-full min-w-28 rounded-lg border border-leaf-700/30 bg-white px-3 py-1.5 text-center">
                    <span className="block text-sm text-ink-muted">{t(`auth.draftRole.${k}`)}</span>
                    <span className="block text-base font-semibold break-words">{draft[k].trim()}</span>
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-center text-base">{t("auth.draftNext")}</p>
      </div>
    </details>
  );
}
