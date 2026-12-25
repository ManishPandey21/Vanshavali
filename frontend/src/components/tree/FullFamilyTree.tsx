import { useId, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AlertTriangle, CheckCircle2, LocateFixed, Search } from "lucide-react";
import type { FamilyGraphNode } from "../../api/types";
import { useFamilyGraph, type FamilyScope } from "../../api/hooks/familyGraph";
import { useTreeCtx } from "../../lib/tree-context";
import { layoutFamily } from "../../lib/familyLayout";
import { focusFamily, openTowards, type Side } from "../../lib/familyFocus";
import { lifespan } from "../../lib/dates";
import { dirOfText, langOfText } from "../../lib/names";
import { PrivatePersonPlaceholder } from "../person/badges";
import { Button } from "../ui/Button";
import { EmptyState, ErrorAlert, PageSkeleton, Spinner } from "../ui/feedback";
import { READABLE, TreeChart } from "./TreeChart";

const MAX_MATCHES = 8;

/**
 * The complete family (ADR-0034): everyone connected to one person, or every group of the tree.
 * It loads in pages and always says which of four states it is in: loading, partly loaded,
 * stopped before the end, or complete. Only "complete" is ever described as the whole family.
 */
export function FullFamilyTree({
  rootId,
  rootName,
  scope,
  view,
  side = "both",
  selectedId,
  onSelect,
  searchSlot,
  onFullScreen,
}: {
  /** Where the page has its one search box; without it the search stands above the chart. */
  searchSlot?: HTMLElement | null;
  onFullScreen?: (on: boolean) => void;
  rootId: string;
  rootName: string;
  scope: FamilyScope;
  view: "chart" | "list";
  /** Whose ancestors of the starting person are shown (ADR-0049). */
  side?: Side;
  selectedId: string | null;
  onSelect: (personId: string) => void;
}) {
  const { t } = useTranslation();
  const { treeId, tree } = useTreeCtx();
  const navigate = useNavigate();
  const g = useFamilyGraph(treeId, scope, scope === "connected" ? rootId : null);
  const [centre, setCentre] = useState<{ id: string; seq: number } | null>(null);
  const [query, setQuery] = useState("");
  const searchId = useId();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(NONE);
  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  // ADR-0049: the parents' families of people who married in stay closed until they are opened
  const [opened, setOpened] = useState<ReadonlySet<string>>(NONE);
  const [everyone, setEveryone] = useState(false);
  const given = useMemo(
    () => ({ nodes: g.nodes, edges: g.edges, pairs: g.links.filter((l) => l.kind === "union"), links: g.links.filter((l) => l.kind !== "union") }),
    [g.nodes, g.edges, g.links],
  );
  const focus = useMemo(() => focusFamily(given, rootId, opened, side), [given, rootId, opened, side]);
  const closedPeople = everyone ? 0 : g.nodes.length - focus.shown.size;
  const toggleFamily = (id: string) =>
    setOpened((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const layout = useMemo(() => {
    const nodes = everyone ? g.nodes : g.nodes.filter((n) => focus.shown.has(n.id));
    const l = layoutFamily({ nodes, edges: g.edges, links: g.links, rootId: scope === "connected" ? rootId : null }, collapsed);
    const people = new Map<number, number>();
    for (const n of g.nodes) if (n.person) people.set(n.component, (people.get(n.component) ?? 0) + 1);
    return {
      ...l,
      linesOf: rootId,
      // the chart opens on, and returns to, the person it is about
      rootId: l.nodes.has(rootId) ? rootId : l.rootId,
      // a group's label counts everyone in it, closed branches included
      groups: l.groups?.map((b) => ({ ...b, people: people.get(b.index) ?? b.people })),
    };
  }, [g.nodes, g.edges, g.links, focus, everyone, scope, rootId, collapsed]);
  const named = useMemo(() => g.nodes.filter((n) => n.person), [g.nodes]);
  const privateCount = g.nodes.length - named.length;
  const groups = g.components.length;
  const generations = useMemo(() => {
    if (!g.nodes.length) return 0;
    // the tallest group, folded branches included
    const span = new Map<number, [number, number]>();
    for (const n of g.nodes) {
      const [lo, hi] = span.get(n.component) ?? [n.generation, n.generation];
      span.set(n.component, [Math.min(lo, n.generation), Math.max(hi, n.generation)]);
    }
    return Math.max(...[...span.values()].map(([lo, hi]) => hi - lo + 1));
  }, [g.nodes]);
  const matches = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    if (!q) return [];
    return named.filter((n) => n.person!.display_name.toLocaleLowerCase().includes(q)).slice(0, MAX_MATCHES);
  }, [named, query]);
  /** Bring someone to the middle, opening the folded branches if they are inside one. */
  const show = (id: string) => {
    if (!layout.nodes.has(id)) {
      setCollapsed(NONE);
      if (!everyone && !focus.shown.has(id)) {
        const next = openTowards(given, rootId, opened, side, id);
        if (next) setOpened(next);
        else setEveryone(true);
      }
    }
    setCentre((c) => ({ id, seq: (c?.seq ?? 0) + 1 }));
  };
  const go = (n: FamilyGraphNode) => {
    show(n.id);
    if (n.person) onSelect(n.person.id);
    setQuery("");
  };

  const search = (
        <div className="relative w-full">
          <label htmlFor={searchId} className="label">
            {t("treeView.full.search")}
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matches[0]) go(matches[0]);
              }}
              placeholder={t("treeView.full.searchPlaceholder")}
              autoComplete="off"
              className="input pl-9!"
            />
          </div>
          {query.trim() && (
            <ul aria-label={t("treeView.full.searchResults")} className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-stone-300 bg-white py-1 shadow-lg">
              {matches.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => go(n)} className="block w-full px-3 py-2 text-left text-sm hover:bg-parchment-deep" lang={langOfText(n.person!.display_name)}>
                    {n.person!.display_name}
                    {lifespan(n.person!, t) && <span className="ml-1 text-ink-muted">({lifespan(n.person!, t)})</span>}
                  </button>
                </li>
              ))}
              {!matches.length && <li className="px-3 py-2 text-sm text-ink-muted">{t(g.complete ? "treeView.full.noMatch" : "treeView.full.noMatchYet")}</li>}
            </ul>
          )}
        </div>
  );
  const closed = view === "chart" && (closedPeople > 0 || everyone || opened.size > 0) && (
    <div className="no-print mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-testid="closed-branches">
            {closedPeople > 0 && <span>{t("treeView.focus.closed", { count: closedPeople })}</span>}
            {closedPeople > 0 && (
              <Button size="sm" variant="secondary" onClick={() => setEveryone(true)}>
                {t("treeView.focus.openAll")}
              </Button>
            )}
            {(everyone || opened.size > 0) && (
              <Button size="sm" variant="secondary" onClick={() => { setEveryone(false); setOpened(NONE); }}>
                {t("treeView.focus.closeAll")}
              </Button>
            )}
    </div>
  );

  return (
    <div className="flex flex-col">
      {searchSlot ? createPortal(search, searchSlot) : searchSlot === undefined && <div className="no-print mb-3 lg:w-80">{search}</div>}

      {/* One live region for the four states, so progress and completeness are announced, not only shown. */}
      <div role="status" aria-live="polite" className={g.status === "complete" ? "order-last mt-2" : "mb-2"} data-testid="family-status" data-status={g.status}>
        {g.status === "loading" && <PageSkeleton kind="chart" />}
        {g.status === "partial" && (
          <p className="flex items-center gap-2 rounded-lg bg-haldi-100 px-3 py-2 text-sm text-haldi-700">
            <Spinner /> {t("treeView.full.partial", { loaded: g.loadedPeople, total: g.totalPeople })}
          </p>
        )}
        {g.status === "incomplete" && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-haldi-100 px-3 py-2 text-sm text-haldi-700">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            <span>{g.nodes.length ? t("treeView.full.incomplete", { loaded: g.loadedPeople, total: g.totalPeople }) : t("treeView.full.failed")}</span>
            <Button size="sm" variant="secondary" onClick={() => void g.resume()}>
              {t("treeView.full.resume")}
            </Button>
          </div>
        )}
        {g.status === "complete" && g.nodes.length > 0 && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
            <CheckCircle2 className="size-4 text-green-800" aria-hidden />
            <span>
              {scope === "connected"
                ? t("treeView.full.completeConnected", { name: rootName, count: g.totalPeople })
                : t("treeView.full.completeAll", { count: g.totalPeople })}
            </span>
            <span>· {t("home.generations", { count: generations })}</span>
            {scope === "all" && <span>· {t("treeView.full.groups", { count: groups })}</span>}
            {privateCount > 0 && <span>· {t("treeView.full.privateCount", { count: privateCount })}</span>}
          </p>
        )}
      </div>
      {g.status === "incomplete" && !g.nodes.length && <ErrorAlert error={g.error} />}

      {g.status === "complete" && scope === "connected" && g.nodes.length <= 1 && (
        <EmptyState title={t("treeView.full.alone", { name: rootName })}>{t("treeView.full.aloneHint")}</EmptyState>
      )}
      {g.nodes.length > (scope === "connected" ? 1 : 0) &&
        (view === "chart" ? (
          <>
            {scope === "connected" && (
              <div className="mb-2">
                <Button size="sm" variant="ghost" icon={<LocateFixed className="size-4" aria-hidden />} onClick={() => show(rootId)}>
                  {t("treeView.full.centreOnStart", { name: rootName })}
                </Button>
              </div>
            )}
            <div aria-busy={g.status === "partial"}>
              <TreeChart
                layout={layout}
                layoutKey={`${treeId}:full:${scope}:${scope === "all" ? "all" : rootId}`}
                viewKey={`${scope}:${scope === "connected" ? rootId : ""}`}
                centreOn={centre}
                onOpen={(id) => navigate(`/t/${treeId}/people/${id}`)}
                onSelect={onSelect}
                selectedId={selectedId}
                collapsed={collapsed}
                onToggleCollapse={toggle}
                onExpandAll={() => setCollapsed(NONE)}
                familyControl={everyone ? undefined : (n) => (!n.person ? null : opened.has(n.id) ? "hide" : focus.closed.has(n.id) ? "show" : null)}
                onFamilyToggle={toggleFamily}
                youId={tree.my_linked_person_id}
                minOpenScale={READABLE}
                onFullScreen={onFullScreen}
              />
            </div>
            {closed}
          </>
        ) : (
          <FamilyList nodes={g.nodes} edges={g.edges} links={g.links} treeId={treeId} grouped={scope === "all" && groups > 1} />
        ))}
      {scope === "all" && g.status === "complete" && groups > 1 && <p className="mt-2 text-sm text-ink-muted">{t("treeView.scope.allHint")}</p>}
    </div>
  );
}

const NONE: ReadonlySet<string> = new Set();

/** Text alternative to the chart: each group, row by row, naming every person's parents and partners. */
function FamilyList({
  nodes,
  edges,
  links,
  treeId,
  grouped,
}: {
  nodes: readonly FamilyGraphNode[];
  edges: ReturnType<typeof useFamilyGraph>["edges"];
  links: ReturnType<typeof useFamilyGraph>["links"];
  treeId: string;
  grouped: boolean;
}) {
  const { t } = useTranslation();
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const parents = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const e of edges) m.set(e.target, [...(m.get(e.target) ?? []), e.source]);
    return m;
  }, [edges]);
  const partners = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const l of links) {
      if (l.kind !== "union") continue;
      m.set(l.a, [...(m.get(l.a) ?? []), l.b]);
      m.set(l.b, [...(m.get(l.b) ?? []), l.a]);
    }
    return m;
  }, [links]);
  const sections = useMemo(() => {
    const m = new Map<number, Map<number, FamilyGraphNode[]>>();
    for (const n of nodes) {
      const rows = m.get(n.component) ?? new Map<number, FamilyGraphNode[]>();
      rows.set(n.generation, [...(rows.get(n.generation) ?? []), n]);
      m.set(n.component, rows);
    }
    return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([c, rows]) => ({ c, rows: [...rows.entries()].sort((a, b) => a[0] - b[0]) }));
  }, [nodes]);
  const name = (id: string) => byId.get(id)?.person?.display_name ?? t("person.privatePerson");

  return (
    <div className="space-y-4">
      {sections.map(({ c, rows }) => (
        <section key={c} className="card p-4" aria-label={grouped ? t("treeView.groupLabel", { n: c + 1, count: rows.reduce((s, [, r]) => s + r.filter((n) => n.person).length, 0) }) : undefined}>
          {grouped && (
            <h2 className="font-display text-lg font-semibold">
              {t("treeView.groupLabel", { n: c + 1, count: rows.reduce((s, [, r]) => s + r.filter((n) => n.person).length, 0) })}
            </h2>
          )}
          {rows.map(([gen, people], i) => (
            <div key={gen} className="mt-3 first:mt-0">
              {grouped ? (
                <h3 className="font-display font-semibold">{t("treeView.full.generationN", { n: i + 1 })}</h3>
              ) : (
                <h2 className="font-display font-semibold">{t("treeView.full.generationN", { n: i + 1 })}</h2>
              )}
              <ul className="mt-1 space-y-2">
                {people.map((n) => (
                  <li key={n.id} className="text-sm">
                    {n.person ? (
                      <Link to={`/t/${treeId}/people/${n.person.id}`} lang={langOfText(n.person.display_name)} dir={dirOfText(n.person.display_name)} className="font-medium text-kumkum-800 underline-offset-2 hover:underline">
                        {n.person.display_name}
                      </Link>
                    ) : (
                      <PrivatePersonPlaceholder />
                    )}
                    {n.person && lifespan(n.person, t) && <span className="ml-1 text-ink-muted">({lifespan(n.person, t)})</span>}
                    {n.person && n.person.profile_status !== "unknown" && <span className="ml-1 text-sm text-ink-muted">· {t(`enum.profileStatus.${n.person.profile_status}`)}</span>}
                    {(parents.get(n.id)?.length ?? 0) > 0 && (
                      <p className="text-sm text-ink-muted">
                        {t("treeView.parentsAre")} {parents.get(n.id)!.map(name).join(", ")}
                      </p>
                    )}
                    {(partners.get(n.id)?.length ?? 0) > 0 && (
                      <p className="text-sm text-ink-muted">
                        {t("treeView.full.partnersAre")} {partners.get(n.id)!.map(name).join(", ")}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
