import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { PersonSummary, VizPerson } from "../../api/types";
import { useStartPerson } from "../../api/hooks/home";
import { usePerson } from "../../api/hooks/people";
import { useTreeCtx } from "../../lib/tree-context";
import { recentPeople } from "../../lib/recent";
import { COLOR_BYS, type ColorBy } from "../../lib/vizColors";
import { PersonPicker } from "../../components/pickers";
import { PageHeader } from "../../components/ui/feedback";
import { Tabs } from "../../components/ui/Tabs";
import { AncestryChart, DEFAULT_ANCESTRY, FAN_SHAPES, type AncestrySettings, type FanShape } from "../../components/viz/AncestryChart";
import { NodeGraph } from "../../components/viz/NodeGraph";
import { LifespanChart } from "../../components/viz/LifespanChart";
import { StoryTimeline } from "../../components/viz/StoryTimeline";
import { GeoMapView } from "../../components/viz/GeoMapView";
import { FamilyTreeView } from "../../components/viz/FamilyTreeView";
import { PresetBar } from "../../components/viz/PresetBar";

export const CHARTS = ["fan", "graph", "pedigree", "family", "lifespan", "events", "map"] as const;
type ChartId = (typeof CHARTS)[number];
const NEEDS_ROOT = new Set<ChartId>(["fan", "graph", "pedigree", "family", "events"]);

/** Fan chart, dynamic graph, pedigree, family tree, lifespans, event timeline and map. */
export function VisualizationsPage() {
  const { t } = useTranslation();
  const { treeId, tree } = useTreeCtx();
  const [params, setParams] = useSearchParams();
  const chart = (CHARTS as readonly string[]).includes(params.get("chart") ?? "") ? (params.get("chart") as ChartId) : "fan";
  // ADR-0040 §1.5: an empty `root=` means the user cleared the centre to search for someone else.
  // Only a missing parameter falls back to their own (or a recently viewed) person.
  const rootParam = params.get("root");
  const known = rootParam ?? tree.my_linked_person_id ?? recentPeople(treeId)[0];
  // nobody named yet: the person with the most family around them, so no chart opens empty (audit item 38)
  const start = useStartPerson(treeId, known === undefined);
  const wantedId = known ?? start.data?.person?.id ?? "";
  const root = usePerson(treeId, wantedId || undefined);
  // only someone the viewer may see can be the centre: an unknown or hidden person is not drawn
  const unavailable = !!wantedId && root.isError;
  const rootId = unavailable ? "" : wantedId;
  const settings: AncestrySettings = {
    generations: Number(params.get("gen")) || DEFAULT_ANCESTRY.generations,
    colorBy: (COLOR_BYS as string[]).includes(params.get("color") ?? "") ? (params.get("color") as ColorBy) : DEFAULT_ANCESTRY.colorBy,
    showMissing: params.get("gaps") !== "0",
    shape: (FAN_SHAPES as readonly string[]).includes(params.get("shape") ?? "") ? (params.get("shape") as FanShape) : DEFAULT_ANCESTRY.shape,
  };
  // ADR-0040: earlier centres of the fan/pedigree in this visit, so the user can step back
  const [trail, setTrail] = useState<{ id: string; name: string }[]>([]);
  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };
  const setAncestry = (s: AncestrySettings) => update({ gen: String(s.generations), color: s.colorBy, gaps: s.showMissing ? "1" : "0", shape: s.shape });
  /** A new history entry, so the browser's Back returns to the previous centre. */
  const recentre = (p: VizPerson) => {
    const here = root.data ? { id: root.data.id, name: root.data.display_name } : null;
    setTrail((old) => {
      const cut = old.findIndex((e) => e.id === p.id);
      if (cut >= 0) return old.slice(0, cut);
      return here && !old.some((e) => e.id === here.id) ? [...old, here] : old;
    });
    const next = new URLSearchParams(params);
    next.set("root", p.id);
    setParams(next);
  };
  const backTo = (id: string) => {
    setTrail((old) => old.slice(0, Math.max(0, old.findIndex((e) => e.id === id))));
    const next = new URLSearchParams(params);
    next.set("root", id);
    setParams(next);
  };
  const crumbs = (chart === "fan" || chart === "pedigree") && trail.length > 0 && root.data && (
    <nav aria-label={t("viz.fan.trail")} className="flex flex-wrap items-center gap-1 text-sm">
      {trail.map((e) => (
        <span key={e.id} className="inline-flex items-center gap-1">
          <button type="button" className="rounded px-1 text-kumkum-800 underline hover:bg-parchment-deep" onClick={() => backTo(e.id)}>
            {e.name}
          </button>
          <ChevronRight className="size-4 text-ink-muted" aria-hidden />
        </span>
      ))}
      <span aria-current="page" className="px-1 font-semibold">
        {root.data.display_name}
      </span>
    </nav>
  );
  /** Choosing from the search is a new centre (Back returns); clearing keeps the search open. */
  const [picked, setPicked] = useState<PersonSummary | null>(null);
  const chooseRoot = (p: PersonSummary | null) => {
    setTrail([]);
    setPicked(p);
    const next = new URLSearchParams(params);
    next.set("root", p ? p.id : "");
    setParams(next, { replace: !p });
  };
  // the picked person stands in while their full record loads, so the picker (and focus) stays put
  const centre = rootId ? ((root.data as PersonSummary | undefined) ?? (picked?.id === rootId ? picked : null)) : null;
  const rootPicker = (
    <div className="w-full max-w-sm">
      {rootId && !centre ? (
        // the current centre is still loading: no search box flashing up in its place
        <div aria-busy="true">
          <p className="label">{t("viz.rootPerson")}</p>
          <p className="rounded-lg border border-stone-200 px-3 py-2 text-sm text-ink-muted">{t("common.loading")}</p>
        </div>
      ) : (
        <PersonPicker
          treeId={treeId}
          label={t("viz.rootPerson")}
          value={centre}
          onChange={chooseRoot}
          hint={rootId ? undefined : t("viz.searchRoot")}
        />
      )}
      {unavailable && (
        <p role="status" className="mt-2 text-sm text-ink-muted">
          {t("viz.rootUnavailable")}
        </p>
      )}
    </div>
  );
  return (
    <div>
      <PageHeader title={t("viz.title")} subtitle={<span className="max-sm:hidden">{t("viz.subtitle")}</span>} />
      <Tabs label={t("viz.charts")} tabs={CHARTS.map((id) => ({ id, label: t(`viz.chart.${id}`) }))} active={chart} onChange={(id) => update({ chart: id })}>
        <div className="space-y-4">
          {(NEEDS_ROOT.has(chart) || chart === "lifespan" || chart === "map") && rootPicker}
          {NEEDS_ROOT.has(chart) && !rootId && !start.isLoading && <p className="card p-4 text-base">{t("viz.pickRoot")}</p>}
          {crumbs}
          {rootId && chart === "fan" && <AncestryChart key={`fan-${rootId}`} kind="fan" rootId={rootId} settings={settings} onSettings={setAncestry} onRecentre={recentre} />}
          {rootId && chart === "pedigree" && <AncestryChart key={`ped-${rootId}`} kind="pedigree" rootId={rootId} settings={settings} onSettings={setAncestry} onRecentre={recentre} />}
          {rootId && chart === "graph" && <NodeGraph rootId={rootId} />}
          {rootId && chart === "family" && <FamilyTreeView key={rootId} rootId={rootId} />}
          {rootId && chart === "events" && <StoryTimeline personId={rootId} />}
          {chart === "lifespan" && <LifespanChart rootId={rootId || undefined} />}
          {chart === "map" && <GeoMapView personId={rootParam && !unavailable ? rootParam : undefined} />}
          {/* what the chart is for and how to use it, after the chart itself (audit item 37) */}
          <p className="max-w-prose text-sm text-ink-muted">
            {t(`viz.chartHint.${chart}`)}
            {(chart === "fan" || chart === "pedigree") && rootId && (
              <>
                {" "}
                {t("viz.fan.recentreHint")} <span className="hidden any-pointer-fine:inline">{t("chart.recentreKeys")}</span>
              </>
            )}
          </p>
          {(chart === "fan" || chart === "pedigree") && (
            <PresetBar chartType={chart} settings={{ ...settings }} onApply={(s) => setAncestry({ ...settings, ...(s as Partial<AncestrySettings>) })} />
          )}
        </div>
      </Tabs>
    </div>
  );
}
