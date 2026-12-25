import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { GraphOut, HomeOut, PersonSummary } from "../../api/types";
import { jsonResponse, makeTree, renderWithProviders } from "../../test/utils";
import { formatDay } from "../../lib/dates";
import { DashboardPage } from "./DashboardPage";
import { TreeViewerPage } from "./TreeViewerPage";

const p = (id: string, name: string, extra: Partial<PersonSummary> = {}): PersonSummary =>
  ({ id, display_name: name, profile_status: "deceased", sex_at_birth: "male", ...extra }) as PersonSummary;
// Dates are mostly missing, as in a typical imported tree: the elder is found by climbing, not by age.
const gopal = p("p-gp", "Gopal Rao");
const ravi = p("p-dad", "Ravi Rao");
const asha = p("p-me", "Asha Rao", { profile_status: "living", sex_at_birth: "female", birth_year: 1990 });
const cousin = p("p-c", "Kiran Rao", { birth_year: 1950 });

const ancestorsOfMe: GraphOut = {
  root_id: "p-me", direction: "ancestors", depth: 25, truncated: false,
  nodes: [
    { id: "p-me", person: asha, generation: 0 },
    { id: "p-dad", person: ravi, generation: -1 },
    { id: "p-gp", person: gopal, generation: -2 },
  ],
  edges: [],
};
const descendantsOf = (root: PersonSummary): GraphOut => ({
  root_id: root.id, direction: "descendants", depth: 8, truncated: false,
  nodes: [
    { id: "p-gp", person: gopal, generation: 0 },
    { id: "p-dad", person: ravi, generation: 1 },
    { id: "p-me", person: asha, generation: 2 },
  ],
  edges: [
    { source: "p-gp", target: "p-dad", type: "biological_parent" },
    { source: "p-dad", target: "p-me", type: "biological_parent" },
  ] as GraphOut["edges"],
});

const IN_THREE_DAYS = new Date(Date.now() + 3 * 86_400_000).toLocaleDateString("en-CA");
const homeOf = (people: PersonSummary[]): HomeOut => ({
  people: { total: people.length, living: 1, deceased: 0, gaps: [] },
  generations: 3,
  next_dates: people.length ? [{ kind: "birthday", date: IN_THREE_DAYS, days_until: 3, names: ["Kiran Rao"], person_id: "p-c", years: 76 }] : [],
  progress: people.length ? [
    { side: "father", generation: 3, named: 1, of: 4 },
    { side: "mother", generation: 1, named: 0, of: 1 },
  ] : [],
  new_photos: [],
  joined: people.length ? [{ display_name: "Meera", joined_at: "2026-12-20T10:00:00Z" }] : [],
});

function stub(people: PersonSummary[], home: Partial<HomeOut> = {}) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), "http://x");
      calls.push(url.pathname + url.search);
      const path = url.pathname.replace("/api/v1/trees/tree-1", "");
      const page = (items: unknown[]) => jsonResponse({ items, next_cursor: null });
      if (path === "/people") return page(people);
      if (path === "/start-person") return jsonResponse({ person: people[0] ?? null });
      if (path === "/family-graph")
        return jsonResponse({
          scope: "all", root_id: null, revision: "r1", total_nodes: 3, total_people: 3, components: [{ index: 0, size: 3, people: 3 }], offset: 0,
          nodes: ancestorsOfMe.nodes.map((n) => ({ ...n, component: 0 })),
          edges: [["p-gp", "p-dad"], ["p-dad", "p-me"]].map(([source, target]) => ({ source, target, type: "biological_parent", lineage: "biological" })),
          links: [], complete: true, next_cursor: null,
        });
      if (path === "/claims") return jsonResponse([]);
      if (url.pathname === "/api/v1/auth/me") return jsonResponse({ id: "u-1", email: "reader@example.com" });
      if (path === "/home") return jsonResponse({ ...homeOf(people), ...home });
      if (path === "/all-reminders") return jsonResponse({ on: true, dates: 2, channels: ["email"], lead_days: [0], send_hour: 8, timezone: "Asia/Kolkata" });
      if (path === "/questions/suggestions" || path.endsWith("/photos")) return jsonResponse([]);
      if (path === "/people/p-me/family") return jsonResponse({ person: asha, parents: [{ person: ravi, relationship_id: "r1", relationship_type: "biological_parent" }], siblings: [], unions: [], other_children: [] });
      if (path === "/branches" || path === "/households") return jsonResponse([]);
      if (path === "/places" || path === "/sources") return page([]);
      if (path === "/people/p-me/family-graph") return jsonResponse({ ...descendantsOf(asha), direction: "family", root_id: asha.id, nodes: [...ancestorsOfMe.nodes], edges: descendantsOf(asha).edges });
      if (path.endsWith("/complete-graph")) return jsonResponse({ ...descendantsOf(asha), direction: "complete", root_id: asha.id, nodes: [...ancestorsOfMe.nodes, { id: cousin.id, person: cousin, generation: 0 }] });
      if (path === "/people/p-me/ancestors") return jsonResponse(ancestorsOfMe);
      if (path === "/people/p-gp/descendants") return jsonResponse(descendantsOf(gopal));
      const one = people.find((x) => path === `/people/${x.id}`);
      if (one) return jsonResponse({ ...one, names: [] });
      if (/\/people\/[^/]+\/(ancestors|descendants)$/.test(path)) return jsonResponse({ ...ancestorsOfMe, root_id: path.split("/")[2], nodes: [] });
      return jsonResponse({ error: { code: "not_found", message: path } }, 404);
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("family home", () => {
  it("shows a young tree first, then the family's news", async () => {
    const calls = stub([asha, cousin, ravi, gopal]);
    renderWithProviders(<DashboardPage />, { tree: makeTree({ my_linked_person_id: "p-me" }) });

    const week = await screen.findByRole("region", { name: "News and dates in your family" });
    expect(within(week).getByRole("link", { name: /Kiran Rao's birthday/ })).toHaveTextContent(`in 3 days · ${formatDay(IN_THREE_DAYS, "en")} · 76 years`);
    expect(within(week).getByText("Meera")).toBeInTheDocument();
    expect(screen.getByText("Your father's side: 1 of 4 great-grandparents named")).toBeInTheDocument();
    expect(screen.getByText("Your mother is not named yet.")).toBeInTheDocument();
    const family = await screen.findByRole("region", { name: "Immediate family of Asha Rao" });
    expect(within(family).getByRole("button", { name: /^Ravi Rao/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Whole family" })).toHaveAttribute("href", "/t/tree-1/tree/p-me?dir=complete");
    expect(screen.getByRole("link", { name: "Your tree has begun: 4 people, 3 generations" })).toHaveAttribute("href", "/t/tree-1/people");
    expect(family.compareDocumentPosition(week) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // one request for the page's news, not one per person (UX audit D4)
    expect(calls.filter((c) => /\/people\/[^/]+$/.test(c))).toEqual([]);
  });

  it("shows a large family first too", async () => {
    stub([asha, cousin, ravi, gopal], { people: { total: 150, living: 90, deceased: 60, gaps: [] } });
    renderWithProviders(<DashboardPage />, { tree: makeTree({ my_linked_person_id: "p-me" }) });
    const week = await screen.findByRole("region", { name: "News and dates in your family" });
    const family = await screen.findByRole("region", { name: "Immediate family of Asha Rao" });
    expect(family.compareDocumentPosition(week) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("says “This week” only of the next seven days, and nothing about a quiet week above a young tree", async () => {
    const far = new Date(Date.now() + 15 * 86_400_000).toLocaleDateString("en-CA");
    stub([asha], { next_dates: [{ kind: "birthday", date: far, days_until: 15, names: ["Kiran Rao"], person_id: "p-c", years: null }], joined: [] });
    const first = renderWithProviders(<DashboardPage />, { tree: makeTree({ my_linked_person_id: "p-me" }) });
    expect(await screen.findByRole("heading", { name: "Coming up" })).toBeInTheDocument();
    expect(screen.queryByText(/this week/i)).not.toBeInTheDocument();
    first.unmount();

    stub([asha], { next_dates: [], joined: [] });
    renderWithProviders(<DashboardPage />, { tree: makeTree({ my_linked_person_id: "p-me" }) });
    expect(await screen.findByRole("link", { name: "Your tree has begun: 1 person, 3 generations" })).toBeInTheDocument();
    expect(screen.queryByText(/quiet week/)).not.toBeInTheDocument();
  });

  it("greets an empty tree with one way to plant the first name", async () => {
    stub([]);
    renderWithProviders(<DashboardPage />);
    expect(await screen.findByRole("heading", { name: "Your vanshavali starts with one name" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add the first person" })).toHaveAttribute("href", "/t/tree-1/people/new");
    expect(screen.queryByRole("group", { name: "Family tree chart" })).not.toBeInTheDocument();
  });

  it("does not offer adding people to a viewer who may not", async () => {
    stub([]);
    renderWithProviders(<DashboardPage />, { tree: makeTree({ my_roles: ["VIEWER"], my_permissions: ["tree.read"] }) });
    expect(await screen.findByRole("heading", { name: "Nobody has been added yet" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Add the first person|Add person/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Invite family" })).not.toBeInTheDocument();
  });
});

describe("the Tree page", () => {
  it("opens the full chart around the reader, with every view one tap away", async () => {
    const calls = stub([asha, cousin, ravi, gopal]);
    renderWithProviders(<TreeViewerPage />, { tree: makeTree({ my_linked_person_id: "p-me" }), route: "/t/tree-1/tree" });
    // the grandfather is on it: more than the close family's own ring
    expect(await screen.findByRole("group", { name: "Family tree chart" })).toBeInTheDocument();
    expect(calls.some((c) => c.includes("/people/p-me/family-graph"))).toBe(true);
    const views = screen.getByRole("group", { name: "What to show" });
    expect(within(views).getAllByRole("button").map((b) => b.textContent)).toEqual(["Close family", "Both sides of the family", "Whole family", "Connected family", "Ancestors", "Descendants"]);
    expect(within(views).getByRole("button", { name: "Both sides of the family" })).toHaveAttribute("aria-pressed", "true");
  });

  it("closes the phone's view sheet as soon as something is chosen", async () => {
    stub([asha, cousin, ravi, gopal]);
    renderWithProviders(<TreeViewerPage />, { tree: makeTree({ my_linked_person_id: "p-me" }), route: "/t/tree-1/tree" });
    await userEvent.click(await screen.findByRole("button", { name: "View: Both sides of the family" }));
    expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
    // each view says in a line what it shows
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByRole("button", { name: "Whole family" })).toHaveAccessibleDescription(/Everyone in this tree/);
    expect(within(sheet).getByRole("group", { name: "What to show" }).querySelectorAll('[id$="-hint"]')).toHaveLength(6);
    await userEvent.click(within(sheet).getByRole("button", { name: "Close family" }));
    expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View: Close family" })).toHaveFocus();
  });
});

describe("tree viewer with nobody to start from", () => {
  it("opens on the person with the most family around them and asks once who the reader is", async () => {
    const calls = stub([asha, cousin, ravi, gopal]);
    const unlinked = { tree: makeTree({ my_linked_person_id: null }), route: "/t/tree-1/tree" };
    const first = renderWithProviders(<TreeViewerPage />, unlinked);
    expect(await screen.findByRole("group", { name: "Family tree chart" })).toBeInTheDocument();
    // the server names the starting person: the tree's people are not downloaded to find one (audit item 64)
    expect(calls.some((c) => c.endsWith("/start-person"))).toBe(true);
    expect(calls.filter((c) => /\/people(\?|$)/.test(c))).toEqual([]);
    const question = await screen.findByRole("region", { name: "Which one is you?" });
    expect(within(question).getByRole("button", { name: "Find me" })).toBeInTheDocument();
    await userEvent.click(within(question).getByRole("button", { name: "Not now" }));
    expect(screen.queryByRole("region", { name: "Which one is you?" })).not.toBeInTheDocument();
    first.unmount();
    renderWithProviders(<TreeViewerPage />, unlinked);
    expect(await screen.findByRole("group", { name: "Family tree chart" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Which one is you?" })).not.toBeInTheDocument();
  });

  it("offers to add the first person to an empty tree, and tells a viewer who can", async () => {
    stub([]);
    const owner = renderWithProviders(<TreeViewerPage />, { tree: makeTree({ my_linked_person_id: null }), route: "/t/tree-1/tree" });
    expect(await screen.findByRole("link", { name: "Add the first person" })).toHaveAttribute("href", "/t/tree-1/people/new");
    expect(screen.queryByText(/Show fewer|person shown/)).not.toBeInTheDocument();
    owner.unmount();
    renderWithProviders(<TreeViewerPage />, { tree: makeTree({ my_linked_person_id: null, my_roles: ["VIEWER"], my_permissions: ["tree.read"] }), route: "/t/tree-1/tree" });
    expect(await screen.findByText(/Nobody has been added yet/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add the first person" })).not.toBeInTheDocument();
  });
});
