import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import type { VizPerson } from "../../api/types";
import { useTreeCtx } from "../../lib/tree-context";
import { yearsLabel } from "../../lib/vizColors";
import { NARROW, useMedia } from "../../lib/useMedia";
import { Dialog } from "../ui/Dialog";

/** Keyboard-reachable details of the person selected in a chart (focus moves to it): beside the chart, or as a sheet over it on a phone. */
export function PersonPanel({ person, onClose, extra }: { person: VizPerson; onClose: () => void; extra?: React.ReactNode }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const ref = useRef<HTMLHeadingElement>(null);
  // the chart stays where it is: scrolling up to the panel would move it from under a second click
  useEffect(() => ref.current?.focus({ preventScroll: true }), [person.id]);
  const narrow = useMedia(NARROW);
  const facts = (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {yearsLabel(person) && (
          <>
            <dt className="text-ink-muted">{t("viz.panel.life")}</dt>
            <dd>{yearsLabel(person)}</dd>
          </>
        )}
        <dt className="text-ink-muted">{t("viz.panel.status")}</dt>
        <dd>{t(`enum.profileStatus.${person.profile_status}`)}</dd>
        {person.birth_place && (
          <>
            <dt className="text-ink-muted">{t("viz.panel.birthPlace")}</dt>
            <dd>{[person.birth_place.name, person.birth_place.district, person.birth_place.state].filter(Boolean).join(", ")}</dd>
          </>
        )}
        {person.village && (
          <>
            <dt className="text-ink-muted">{t("viz.panel.village")}</dt>
            <dd>{person.village}</dd>
          </>
        )}
        <dt className="text-ink-muted">{t("viz.panel.events")}</dt>
        <dd>{person.event_count ?? 0}</dd>
        {person.completeness && (
          <>
            <dt className="text-ink-muted">{t("viz.panel.completeness")}</dt>
            <dd>
              {Math.round(person.completeness.score * 100)}%
              {(person.completeness.missing ?? []).length > 0 && (
                <span className="block text-sm text-ink-muted">
                  {t("viz.panel.missing")}: {(person.completeness.missing ?? []).map((m) => t(`viz.missing.${m}`)).join(", ")}
                </span>
              )}
            </dd>
          </>
        )}
      </dl>
      {extra}
      <Link className="inline-flex min-h-11 items-center font-medium text-kumkum-800 underline" to={`/t/${treeId}/people/${person.id}`}>
        {t("viz.panel.openProfile")}
      </Link>
    </>
  );
  if (narrow)
    return (
      <Dialog open onClose={onClose} title={person.display_name} size="sm">
        <div className="space-y-4 text-base">{facts}</div>
      </Dialog>
    );
  return (
    <aside className="card no-print sticky top-20 z-10 max-h-[calc(100dvh-6rem)] space-y-2 overflow-y-auto p-4" aria-labelledby="viz-panel-name">
      <div className="flex items-start justify-between gap-2">
        <h2 id="viz-panel-name" ref={ref} tabIndex={-1} className="min-w-0 font-display text-lg [overflow-wrap:anywhere] font-semibold focus:outline-none">
          {person.display_name}
        </h2>
        <button type="button" onClick={onClose} className="-my-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-parchment-deep" aria-label={t("common.close")}>
          <X className="size-5" aria-hidden />
        </button>
      </div>
      {facts}
    </aside>
  );
}
