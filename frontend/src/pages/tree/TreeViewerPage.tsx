import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AlertTriangle, ChevronsDown, ChevronsUp, List, Network, Users } from "lucide-react";
import type { Lineage, PersonSummary } from "../../api/types";
import { useGraph, usePerson, usePersonBranches } from "../../api/hooks/people";
import { mergeBranches } from "../../lib/branches";
import { layoutGraph } from "../../lib/treeLayout";
import { useTreeCtx } from "../../lib/tree-context";
import { forgetPerson } from "../../lib/recent";
import { ApiError } from "../../api/client";
import { useFamilyApex } from "../../lib/apex";
import { PersonPicker } from "../../components/pickers";
import { TreeChart } from "../../components/tree/TreeChart";
import { FamilyView } from "../../components/tree/FamilyView";
import { TreePersonPanel } from "../../components/tree/TreePersonPanel";
import { TreeList } from "../../components/tree/TreeList";
import { FullFamilyTree } from "../../components/tree/FullFamilyTree";
import { Button } from "../../components/ui/Button";
import { EmptyState, ErrorAlert, PageHeader, Spinner } from "../../components/ui/feedback";
import { LineageToggle } from "./person/FamilyTab";

const MAX_DEPTH = 25;

export function TreeViewerPage() {
  const { personId } = useParams();
  const { t } = useTranslation();
  const { treeId, tree } = useTreeCtx();
  const navigate = useNavigate();
  const [scopeParams] = useSearchParams();
  // A remembered starting person may since have been removed from the tree. Only an explicit link
  // (personId in the URL) is allowed to end in "not found"; a remembered one is dropped instead.
  const [gone, setGone] = useState<readonly string[]>([]);
  const candidates = [tree.my_linked_person_id].filter((id): id is string => !!id && !gone.includes(id));
  const remembered = personId ?? candidates[0] ?? "";
  // With nobody to start from, open on the family elder rather than an empty search box.
  const apex = useFamilyApex(treeId, tree.my_linked_person_id);
  const fallbackRoot = remembered || apex.apexId || "";
  const root = usePerson(treeId, fallbackRoot || undefined);

  const missing = !personId && !!remembered && root.error instanceof ApiError && root.error.status === 404 ? remembered : null;
  useEffect(() => {
    if (!missing) return;
    forgetPerson(treeId, missing);
    setGone((g) => (g.includes(missing) ? g : [...g, missing]));
  }, [missing, treeId]);

  if (missing || (!remembered && apex.isLoading)) return <Spinner />;
  if (!fallbackRoot || (!remembered && !["complete", "connected"].includes(scopeParams.get("dir") ?? ""))) {
    return (
      <div>
        <PageHeader title={t("treeView.title")} subtitle={t("everyday.noLinked")} />
        <div className="card max-w-md p-4">
          <PersonPicker treeId={treeId} label={t("treeView.startFrom")} value={null} onChange={(p: PersonSummary | null) => p && navigate(`/t/${treeId}/tree/${p.id}`)} />
        </div>
      </div>
    );
  }
  if (root.isLoading) return <Spinner />;
  if (root.error || !root.data) return <ErrorAlert error={root.error} />;
  return (
    <TreeViewer
      key={root.data.id}
      rootId={root.data.id}
      rootName={root.data.display_name}
      defaultDirection="family"
    />
  );
}

function TreeViewer({
  rootId,
  rootName,
  defaultDirection,
}: {
  rootId: string;
  rootName: string;
  defaultDirection: "family";
}) {
  const { t } = useTranslation();
  const { treeId, tree } = useTreeCtx();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const dirParam = params.get("dir");
  const direction = dirParam === "descendants" || dirParam === "ancestors" || dirParam === "family" || dirParam === "complete" || dirParam === "connected" ? dirParam : defaultDirection;
  const full = direction === "complete" || direction === "connected";
  const scope = params.get("scope") === "all" || (direction === "complete" && !params.has("scope")) ? "all" : "connected";
  const viewParam = params.get("view");
  const view = viewParam === "list" ? "list" : viewParam === "family" ? "family" : "chart";
  const location = useLocation();
  // "Centre here" re-mounts the viewer on the new person; the selection travels in history state.
  const [selected, setSelected] = useState<string | null>(() => (location.state as { select?: string } | null)?.select ?? null);
  const [depth, setDepth] = useState(MAX_DEPTH);
  const [lineage, setLineage] = useState<Lineage[]>([]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  // the focused views keep their own, limited query; the complete family loads through FullFamilyTree
  const graph = useGraph(treeId, full ? "" : rootId, full ? "descendants" : direction, depth, lineage);
  const centre = (id: string) => {
    navigate(`/t/${treeId}/tree/${id}?${params.toString()}`, { state: { select: id } });
  };

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    next.set(k, v);
    setParams(next, { replace: true });
  };
  const toggleCollapse = (id: string) =>
    setCollapsed((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  // ADR-0040: branches opened from the User Family Tree, in opening order
  const [opened, setOpened] = useState<string[]>([]);
  const [centreOn, setCentreOn] = useState<{ id: string; seq: number } | null>(null);
  const [announce, setAnnounce] = useState("");
  const [announceBranch, setAnnounceBranch] = useState<string | null>(null);
  const expandable = direction === "family" && view === "chart";
  const branchQueries = usePersonBranches(treeId, expandable ? opened : [], lineage);
  const branchesLoaded = branchQueries.every((q) => !q.isFetching);
  const merged = useMemo(() => {
    if (!graph.data || !expandable || !opened.length) return null;
    const ready = opened.flatMap((anchor, i) => (branchQueries[i]?.data ? [{ anchor, graph: branchQueries[i].data! }] : []));
    return ready.length ? mergeBranches(graph.data, ready) : null;
  }, [graph.data, expandable, opened, branchQueries]);
  // the opened branches go into the same User Family Tree layout (ADR-0037 sides, ADR-0040 siblings and in-laws)
  const expandedLayout = useMemo(() => (merged ? layoutGraph(merged.graph, collapsed) : undefined), [merged, collapsed]);
  const nameOf = (id: string) => (merged?.graph ?? graph.data)?.nodes.find((n) => n.id === id)?.person?.display_name ?? "";
  const loadedBranchCount = branchQueries.filter((q) => q.data).length;
  const branchState = (id: string, more?: boolean): "show" | "hide" | null => (opened.includes(id) ? "hide" : more ? "show" : null);
  const toggleBranch = (id: string) => {
    const name = nameOf(id);
    setAnnounceBranch(null);
    if (opened.includes(id)) {
      // hiding a branch also hides the branches opened from inside it
      const keep = opened.filter((o) => o !== id);
      const base = graph.data;
      const ready = keep.flatMap((anchor) => {
        const q = branchQueries[opened.indexOf(anchor)];
        return q?.data ? [{ anchor, graph: q.data }] : [];
      });
      const still = base ? mergeBranches(base, ready) : null;
      setOpened(still ? keep.filter((o) => !still.orphaned.includes(o)) : keep);
      setAnnounce(t("treeView.branch.hidden", { name }));
    } else {
      setOpened((o) => [...o, id]);
      setAnnounce("");
      setAnnounceBranch(id);
    }
    setCentreOn((c) => ({ id, seq: (c?.seq ?? 0) + 1 }));
  };
  const maxGen = graph.data ? Math.max(0, ...graph.data.nodes.map((n) => Math.abs(n.generation))) : 0;
  const mayHaveMore = !!graph.data && maxGen >= depth && depth < MAX_DEPTH;

  return (
    <div>
      <PageHeader
        title={direction === "complete" ? t("everyday.completeTree") : direction === "family" ? t("everyday.userTreeFor", { name: rootName }) : t("treeView.titleFor", { name: rootName })}
        subtitle={t("treeView.subtitle")}
        actions={
          <div className="w-full sm:w-64">
            <PersonPicker treeId={treeId} label={t("treeView.changeRoot")} value={null} onChange={(p) => p && navigate(`/t/${treeId}/tree/${p.id}?${params.toString()}`)} />
          </div>
        }
      />
      <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {(
            <div role="group" aria-label={t("treeView.direction")} className="inline-flex max-w-full flex-wrap rounded-lg border border-stone-300 bg-white p-0.5">
              {(["family", "complete", "connected", "ancestors", "descendants"] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={direction === d}
                  onClick={() => {
                    setCollapsed(new Set());
                    const next = new URLSearchParams(params);
                    next.set("dir", d);
                    if (d === "complete") next.set("scope", "all");
                    else if (d === "connected") next.set("scope", "connected");
                    else next.delete("scope");
                    if (view === "family") next.set("view", "chart");
                    setParams(next, { replace: true });
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm ${direction === d ? "bg-kumkum-700 text-white" : ""}`}
                >
                  {d === "ancestors" ? <ChevronsUp className="size-4" aria-hidden /> : <ChevronsDown className="size-4" aria-hidden />}
                  {t(d === "family" ? "everyday.userTree" : d === "complete" ? "everyday.completeTree" : `treeView.${d}`)}
                </button>
              ))}
            </div>
          )}
          <div role="group" aria-label={t("treeView.viewMode")} className="inline-flex max-w-full flex-wrap rounded-lg border border-stone-300 bg-white p-0.5">
            <button type="button" aria-pressed={view === "family"} onClick={() => setParam("view", "family")} className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm ${view === "family" ? "bg-parchment-deep font-semibold" : ""}`}>
              <Users className="size-4" aria-hidden /> {t("treeView.family.tab")}
            </button>
            <button type="button" aria-pressed={view === "chart"} onClick={() => setParam("view", "chart")} className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm ${view === "chart" ? "bg-parchment-deep font-semibold" : ""}`}>
              <Network className="size-4" aria-hidden /> {t("treeView.chart")}
            </button>
            <button type="button" aria-pressed={view === "list"} onClick={() => setParam("view", "list")} className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm ${view === "list" ? "bg-parchment-deep font-semibold" : ""}`}>
              <List className="size-4" aria-hidden /> {t("treeView.list")}
            </button>
          </div>
        </div>
        {!(full && view !== "family") && <LineageToggle value={lineage} onChange={setLineage} />}
      </div>

      <div className={selected ? "grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]" : ""}>
        <div className="min-w-0">
          {view === "family" ? (
            <FamilyView focusId={rootId} lineage={lineage} selectedId={selected} onSelect={setSelected} />
          ) : full ? (
            <FullFamilyTree rootId={rootId} rootName={rootName} scope={scope} onScope={(s) => setParam("scope", s)} view={view} selectedId={selected} onSelect={setSelected} />
          ) : (
            <>
              {graph.isLoading && <Spinner />}
              <ErrorAlert error={graph.error} />
              {graph.data && graph.data.truncated && (
                <p role="status" className="mb-2 flex items-center gap-2 rounded-lg bg-haldi-100 px-3 py-2 text-sm text-haldi-700">
                  <AlertTriangle className="size-4" aria-hidden /> {t("treeView.truncated")}
                </p>
              )}
              {graph.data && graph.data.nodes.length <= 1 && (
                <EmptyState title={t(direction === "family" ? "everyday.noConnections" : `treeView.none.${direction}`)}>{t("treeView.noneHint")}</EmptyState>
              )}
              {graph.data && graph.data.nodes.length > 1 && (
                <div aria-busy={graph.isFetching}>
                  {view === "chart" ? (
                    <>
                      <p role="status" className="sr-only">
                        {announceBranch ? (branchQueries[opened.indexOf(announceBranch)]?.data ? t("treeView.branch.shown", { name: nameOf(announceBranch) }) : "") : announce}
                      </p>
                      {!branchesLoaded && <Spinner />}
                      {branchQueries.map((q, i) => q.error && (
                        <div key={opened[i]} className="mb-2 space-y-2">
                          <ErrorAlert error={q.error} title={t("treeView.branch.failed", { name: nameOf(opened[i]) })} />
                          <Button size="sm" variant="secondary" disabled={q.isFetching} onClick={() => { void q.refetch(); }}>{t("common.retry")}</Button>
                        </div>
                      ))}
                      <TreeChart
                        graph={expandedLayout ? undefined : graph.data}
                        layout={expandedLayout}
                        viewKey={`${treeId}:${rootId}:${direction}`}
                        centreOn={expandedLayout ? centreOn : null}
                        onOpen={(id) => navigate(`/t/${treeId}/people/${id}`)}
                        onSelect={setSelected}
                        selectedId={selected}
                        collapsed={collapsed}
                        onToggleCollapse={toggleCollapse}
                        youId={tree.my_linked_person_id}
                        minOpenScale={0.6}
                        layoutKey={expandedLayout ? undefined : `${treeId}:${rootId}:${direction}`}
                        familyControl={expandable ? (n) => branchState(n.id, n.more_family) : undefined}
                        onFamilyToggle={expandable ? toggleBranch : undefined}
                      />
                      {opened.length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                          {loadedBranchCount > 0 && <span className="text-ink-muted">{t("treeView.branch.openCount", { count: loadedBranchCount })}</span>}
                          <Button size="sm" variant="secondary" onClick={() => { setOpened([]); setAnnounceBranch(null); setAnnounce(t("treeView.branch.allHidden")); }}>
                            {t("treeView.branch.hideAll")}
                          </Button>
                        </div>
                      )}
                    </>
                  ) : (
                    <TreeList graph={graph.data} personHref={(id) => `/t/${treeId}/people/${id}`} />
                  )}
                </div>
              )}
            </>
          )}
        </div>
        {selected && (
          <div className="lg:sticky lg:top-4">
            <TreePersonPanel
              personId={selected}
              isFocus={view === "family" && selected === rootId}
              onSelect={setSelected}
              onCentre={centre}
              onClose={() => setSelected(null)}
              branch={(() => {
                if (!expandable) return null;
                const node = (merged?.graph ?? graph.data)?.nodes.find((n) => n.id === selected);
                const state = node ? branchState(node.id, node.more_family) : null;
                return state ? { state, onToggle: () => toggleBranch(selected) } : null;
              })()}
            />
          </div>
        )}
      </div>
      {view === "family" ? (
        <p className="mt-3 text-xs text-ink-muted">{t("treeView.family.hint")}</p>
      ) : full ? null : (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span className="text-ink-muted">{t("treeView.showingGenerations", { count: depth })}</span>
          {graph.data && <span className="text-ink-muted">· {t("treeView.peopleShown", { count: graph.data.nodes.filter((n) => n.person).length })}</span>}
          {mayHaveMore && (
            <Button size="sm" variant="secondary" loading={graph.isFetching} onClick={() => setDepth((d) => Math.min(MAX_DEPTH, d + 2))}>
              {t("treeView.loadMore")}
            </Button>
          )}
          {depth > 3 && (
            <Button size="sm" variant="ghost" onClick={() => setDepth(3)}>
              {t("treeView.reset")}
            </Button>
          )}
          <span className="text-xs text-ink-muted">{t("treeView.legend")}</span>
        </div>
      )}
    </div>
  );
}
