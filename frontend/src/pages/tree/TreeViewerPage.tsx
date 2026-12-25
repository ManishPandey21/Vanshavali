import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Search, Sprout, Users } from "lucide-react";
import type { Lineage } from "../../api/types";
import { useGraph, usePerson, usePersonBranches } from "../../api/hooks/people";
import { mergeBranches } from "../../lib/branches";
import { SIDES, focusFamily, type Side } from "../../lib/familyFocus";
import { layoutGraph } from "../../lib/treeLayout";
import { useTreeCtx } from "../../lib/tree-context";
import { forgetPerson } from "../../lib/recent";
import { ApiError } from "../../api/client";
import { useStartPerson } from "../../api/hooks/home";
import { NARROW, useMedia } from "../../lib/useMedia";
import { Perm } from "../../lib/permissions";
import { PersonPicker } from "../../components/pickers";
import { READABLE, TreeChart } from "../../components/tree/TreeChart";
import { FamilyView } from "../../components/tree/FamilyView";
import { TreePersonPanel } from "../../components/tree/TreePersonPanel";
import { TreeList } from "../../components/tree/TreeList";
import { FullFamilyTree } from "../../components/tree/FullFamilyTree";
import { WhichOneIsYou } from "../../components/tree/WhichOneIsYou";
import { Button, ButtonLink } from "../../components/ui/Button";
import { EmptyState, ErrorAlert, PageHeader, PageSkeleton, Spinner } from "../../components/ui/feedback";
import { TreeViewMenu, type TreeScope } from "../../components/tree/TreeViewMenu";

const MAX_DEPTH = 25;

export function TreeViewerPage() {
  const { personId } = useParams();
  const { t } = useTranslation();
  const { treeId, tree, can } = useTreeCtx();
  // A remembered starting person may since have been removed from the tree. Only an explicit link
  // (personId in the URL) is allowed to end in "not found"; a remembered one is dropped instead.
  const [gone, setGone] = useState<readonly string[]>([]);
  const candidates = [tree.my_linked_person_id].filter((id): id is string => !!id && !gone.includes(id));
  const remembered = personId ?? candidates[0] ?? "";
  // With nobody to start from, the server names the person with the most family around them (audit items 29, 64).
  const start = useStartPerson(treeId, !remembered);
  const fallbackRoot = remembered || start.data?.person?.id || "";
  const root = usePerson(treeId, fallbackRoot || undefined);

  const missing = !personId && !!remembered && root.error instanceof ApiError && root.error.status === 404 ? remembered : null;
  useEffect(() => {
    if (!missing) return;
    forgetPerson(treeId, missing);
    setGone((g) => (g.includes(missing) ? g : [...g, missing]));
  }, [missing, treeId]);

  if (missing || (!remembered && start.isLoading) || (fallbackRoot && root.isLoading)) return <PageSkeleton kind="chart" />;
  if (!remembered && start.error) return <ErrorAlert error={start.error} />;
  if (!fallbackRoot) {
    const mayAdd = can(Perm.PERSON_WRITE);
    return (
      <div>
        <PageHeader title={t("treeView.title")} />
        <EmptyState
          icon={<Sprout className="size-8" aria-hidden />}
          title={t("chart.empty.title")}
          action={mayAdd ? <ButtonLink to={`/t/${treeId}/people/new`}>{t("people.addFirst")}</ButtonLink> : undefined}
        >
          {t(mayAdd ? "chart.empty.add" : "chart.empty.viewer")}
        </EmptyState>
      </div>
    );
  }
  if (root.error || !root.data) return <ErrorAlert error={root.error} />;
  // with nobody to start from, everyone is shown: one person alone may have few recorded relatives
  return <TreeViewer key={root.data.id} rootId={root.data.id} rootName={root.data.display_name} defaultDirection={remembered ? "family" : "complete"} />;
}

function TreeViewer({
  rootId,
  rootName,
  defaultDirection,
}: {
  rootId: string;
  rootName: string;
  defaultDirection: "family" | "complete";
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
  // the Tree page opens the full chart; the close family is the picture on Home (ADR-0042 §8)
  const view = viewParam === "list" || viewParam === "family" ? viewParam : "chart";
  const location = useLocation();
  const narrow = useMedia(NARROW);
  const [fullScreen, setFullScreen] = useState(false);
  // on a phone the search opens from its button, so the tree itself comes first (audit item 30)
  const [finding, setFinding] = useState(false);
  const [searchSlot, setSearchSlot] = useState<HTMLDivElement | null>(null);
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
  const expandable = (direction === "family" || direction === "descendants") && view === "chart";
  // ADR-0049: both sides of the starting person, or only their father's or mother's
  const side: Side = SIDES.find((s) => s === params.get("side")) ?? "both";
  const branchQueries = usePersonBranches(treeId, expandable ? opened : [], lineage);
  const branchesLoaded = branchQueries.every((q) => !q.isFetching);
  const merged = useMemo(() => {
    if (!graph.data || !expandable || !opened.length) return null;
    const ready = opened.flatMap((anchor, i) => (branchQueries[i]?.data ? [{ anchor, graph: branchQueries[i].data! }] : []));
    return ready.length ? mergeBranches(graph.data, ready) : null;
  }, [graph.data, expandable, opened, branchQueries]);
  // the opened branches go into the same User Family Tree layout (ADR-0037 sides, ADR-0040 siblings and in-laws)
  const { shownGraph, closed } = useMemo(() => {
    const all = merged?.graph ?? graph.data;
    if (!all || side === "both" || direction === "descendants") return { shownGraph: all, closed: null };
    const f = focusFamily({ nodes: all.nodes, edges: all.edges, pairs: (all.unions ?? []).map((u) => ({ a: String(u.a), b: String(u.b) })) }, rootId, new Set(expandable ? opened : []), side);
    return { shownGraph: { ...all, nodes: all.nodes.filter((n) => f.shown.has(n.id)) }, closed: f.closed };
  }, [merged, graph.data, side, direction, rootId, expandable, opened]);
  const expandedLayout = useMemo(() => (merged && shownGraph ? layoutGraph(shownGraph, collapsed) : undefined), [merged, shownGraph, collapsed]);
  const nameOf = (id: string) => (merged?.graph ?? graph.data)?.nodes.find((n) => n.id === id)?.person?.display_name ?? "";
  const loadedBranchCount = branchQueries.filter((q) => q.data).length;
  const branchState = (id: string, more?: boolean): "show" | "hide" | null => (opened.includes(id) ? "hide" : more || closed?.has(id) ? "show" : null);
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
  /** Close the person's details and go back to their card (audit item 33). */
  const deselect = () => {
    const id = selected;
    setSelected(null);
    if (id) requestAnimationFrame(() => document.querySelector<HTMLElement | SVGElement>(`[data-person="${CSS.escape(id)}"]`)?.focus());
  };
  const close = useRef(deselect);
  close.current = deselect;
  const beside = !!selected && !narrow && !fullScreen;
  useEffect(() => {
    if (!beside) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector('[role="dialog"]') || (e.target as Element).closest?.("input, select, textarea")) return;
      close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [beside]);
  const maxGen = graph.data ? Math.max(0, ...graph.data.nodes.map((n) => Math.abs(n.generation))) : 0;
  const mayHaveMore = !!graph.data && maxGen >= depth && depth < MAX_DEPTH;

  return (
    <div>
      <PageHeader
        title={view === "family" ? t("everyday.userTreeFor", { name: rootName }) : direction === "complete" ? t("everyday.completeTree") : direction === "family" ? t("everyday.userTreeFor", { name: rootName }) : t("treeView.titleFor", { name: rootName })}
        actions={
          <div ref={setSearchSlot} className={`no-print w-full sm:w-72 ${finding ? "" : "max-sm:hidden"}`}>
            {!(full && view !== "family") && <PersonPicker treeId={treeId} label={t("treeView.changeRoot")} value={null} onChange={(p) => p && navigate(`/t/${treeId}/tree/${p.id}?${params.toString()}`)} />}
          </div>
        }
      />
      <div className="no-print mb-3 space-y-3 empty:hidden">
        <WhichOneIsYou />
      </div>
      <div className="no-print mb-3 flex items-start gap-2 sm:block">
        <div className="min-w-0 flex-1">
        <TreeViewMenu
          scope={view === "family" ? "close" : direction}
          view={view === "list" ? "list" : "chart"}
          lineage={!(full && view !== "family") ? lineage : null}
          side={view === "family" || direction === "descendants" ? null : side}
          onSide={(s) => setParam("side", s)}
          onScope={(s: TreeScope) => {
            setCollapsed(new Set());
            const next = new URLSearchParams(params);
            next.delete("scope");
            if (s === "close") {
              next.delete("dir");
              next.set("view", "family");
            } else {
              next.set("dir", s);
              if (s === "complete") next.set("scope", "all");
              if (view === "family") next.set("view", "chart");
            }
            setParams(next, { replace: true });
          }}
          onView={(v) => setParam("view", v)}
          onLineage={setLineage}
        />
        </div>
        <button
          type="button"
          aria-expanded={finding}
          aria-label={t("chart.find")}
          title={t("chart.find")}
          className="grid size-11 shrink-0 place-items-center rounded-lg border border-stone-400 bg-white hover:bg-parchment-deep sm:hidden"
          onClick={() => {
            setFinding(!finding);
            if (!finding) requestAnimationFrame(() => searchSlot?.querySelector("input")?.focus());
          }}
        >
          <Search className="size-5" aria-hidden />
        </button>
      </div>

      <div className={beside ? "grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]" : ""}>
        <div className="min-w-0">
          {view === "family" ? (
            <FamilyView focusId={rootId} lineage={lineage} selectedId={selected} onSelect={setSelected} />
          ) : full ? (
            <FullFamilyTree rootId={rootId} rootName={rootName} scope={scope} view={view} side={side} selectedId={selected} onSelect={setSelected} searchSlot={searchSlot} onFullScreen={setFullScreen} />
          ) : (
            <>
              {graph.isLoading && <PageSkeleton kind="chart" />}
              <ErrorAlert error={graph.error} />
              {graph.data && graph.data.truncated && (
                <p role="status" className="mb-2 flex items-center gap-2 rounded-lg bg-haldi-100 px-3 py-2 text-sm text-haldi-700">
                  <AlertTriangle className="size-4" aria-hidden /> {t("treeView.truncated")}
                </p>
              )}
              {graph.data && graph.data.nodes.length <= 1 && (
                direction === "family" ? (
                  // nobody around them yet: the close family has a place to add each relative
                  <FamilyView focusId={rootId} lineage={lineage} selectedId={selected} onSelect={setSelected} />
                ) : (
                  <EmptyState title={t(`treeView.none.${direction}`)}>{t("treeView.noneHint")}</EmptyState>
                )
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
                      {/* the centred person's own brothers and sisters are folded: said in words, so nobody looks lost */}
                      {(() => {
                        const root = expandable ? graph.data.nodes.find((n) => n.id === rootId) : undefined;
                        return root?.person && branchState(root.id, root.more_family) === "show" ? (
                          <Button size="sm" variant="secondary" className="mb-2" icon={<Users className="size-4" aria-hidden />} onClick={() => toggleBranch(root.id)}>
                            {t("treeView.branch.showSiblings", { name: root.person.display_name })}
                          </Button>
                        ) : null;
                      })()}
                      <TreeChart
                        graph={expandedLayout ? undefined : shownGraph}
                        layout={expandedLayout}
                        viewKey={`${treeId}:${rootId}:${direction}:${side}`}
                        centreOn={expandedLayout ? centreOn : null}
                        onOpen={(id) => navigate(`/t/${treeId}/people/${id}`)}
                        onSelect={setSelected}
                        selectedId={selected}
                        collapsed={collapsed}
                        onToggleCollapse={toggleCollapse}
                        onExpandAll={() => setCollapsed(new Set())}
                        youId={tree.my_linked_person_id}
                        minOpenScale={READABLE}
                        onFullScreen={setFullScreen}
                        layoutKey={expandedLayout ? undefined : `${treeId}:${rootId}:${direction}${side === "both" ? "" : `:${side}`}`}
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
                    <TreeList graph={shownGraph!} personHref={(id) => `/t/${treeId}/people/${id}`} />
                  )}
                </div>
              )}
            </>
          )}
        </div>
        {selected && (
          // below the sticky header, and scrolling by itself when it is longer than the screen (audit item 32)
          <div className={beside ? "sticky top-20" : ""}>
            <TreePersonPanel
              sheet={!beside}
              personId={selected}
              isFocus={view === "family" && selected === rootId}
              onSelect={setSelected}
              onCentre={centre}
              onClose={deselect}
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
        <p className="mt-3 text-sm text-ink-muted">{t("treeView.family.hint")}</p>
      ) : full || (graph.data?.nodes.length ?? 0) <= 1 ? null : (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span className="text-ink-muted">{t("treeView.showingGenerations", { count: depth })}</span>
          {graph.data && <span className="text-ink-muted">· {t("treeView.peopleShown", { count: shownGraph!.nodes.filter((n) => n.person).length })}</span>}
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
        </div>
      )}
    </div>
  );
}
