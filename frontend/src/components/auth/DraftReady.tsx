import { useTranslation } from "react-i18next";
import { Leaf } from "lucide-react";
import type { TreeDraft } from "../../lib/treeDraft";

const ROWS: (keyof TreeDraft)[][] = [["grandfather"], ["father", "mother"], ["self"]];

/**
 * "Your 4 relatives are ready to save": the family sketched on the home page, shown again on the
 * register page so people see what the account is for (UX audit A6). The names never leave this tab.
 */
export function DraftReady({ draft }: { draft: TreeDraft }) {
  const { t } = useTranslation();
  const rows = ROWS.map((row) => row.filter((k) => draft[k].trim())).filter((row) => row.length);
  const count = rows.flat().length;
  return (
    <section aria-labelledby="draft-ready" className="mb-6 rounded-xl border border-leaf-700/30 bg-leaf-50 p-4">
      <h2 id="draft-ready" className="flex items-center gap-2 font-display text-lg font-semibold text-leaf-700">
        <Leaf className="size-5 shrink-0" aria-hidden />
        {t("auth.draftReady", { count })}
      </h2>
      <ol className="mt-3 flex flex-col items-center" aria-label={t("landing.plant.previewLabel")}>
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
    </section>
  );
}
