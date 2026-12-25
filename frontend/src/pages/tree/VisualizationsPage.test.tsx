import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import type { AncestryOut, PersonSummary } from "../../api/types";
import { jsonResponse, makeTree, renderWithProviders } from "../../test/utils";
import { VisualizationsPage } from "./VisualizationsPage";

/** ADR-0040 §1.5: choose the fan's centre by search; clearing it opens the search, never resets it. */
const person = (id: string, name: string): PersonSummary => ({ id, display_name: name, profile_status: "deceased", sex_at_birth: null });
const PEOPLE: Record<string, PersonSummary> = { me: person("me", "Aarav Joshi"), gm: person("gm", "Kamla Joshi"), ggf: person("ggf", "Hari Tiwari") };
// each person's own ancestors: the fan must show the chosen person's, not the old centre's
const PARENT: Record<string, string> = { me: "gm", gm: "ggf" };

function ancestryOf(root: string): AncestryOut {
  const parent = PARENT[root];
  return {
    root_id: root,
    generations: 4,
    summary: `Ancestors of ${PEOPLE[root].display_name}`,
    missing_slots: [],
    nodes: [
      { slot: 1, generation: 0, side: "self", hidden: false, person: { id: root, display_name: PEOPLE[root].display_name, profile_status: "deceased" } },
      ...(parent ? [{ slot: 2, generation: 1, side: "paternal" as const, hidden: false, person: { id: parent, display_name: PEOPLE[parent].display_name, profile_status: "deceased" as const } }] : []),
    ],
  };
}

function serve() {
  const fn = vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), "http://x");
    const path = url.pathname;
    let body: unknown = [];
    if (path.endsWith("/viz/ancestry")) body = ancestryOf(url.searchParams.get("root")!);
    else if (/\/people\/[^/]+$/.test(path)) {
      const id = path.split("/").pop()!;
      if (!PEOPLE[id]) return Promise.resolve(jsonResponse({ error: { code: "not_found", message: "", details: null } }, 404));
      body = PEOPLE[id];
    } else if (path.endsWith("/people")) {
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      body = { items: Object.values(PEOPLE).filter((p) => p.display_name.toLowerCase().includes(q)), next_cursor: null };
    }
    return Promise.resolve(jsonResponse(body));
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

function Where() {
  const loc = useLocation();
  return <output data-testid="where">{loc.search}</output>;
}
const page = (route: string) =>
  renderWithProviders(
    <>
      <VisualizationsPage />
      <Where />
    </>,
    { tree: makeTree({ my_linked_person_id: "me" }), route },
  );
const fan = async (name: string) => (await screen.findAllByText(`Ancestors of ${name}`)).length > 0;

afterEach(() => vi.unstubAllGlobals());

describe("choosing the fan chart's centre (ADR-0040 §1.5)", () => {
  it("clearing the centre opens the search instead of falling back to the user's own person", async () => {
    serve();
    page("/?chart=fan");
    const user = userEvent.setup();
    expect(await fan("Aarav Joshi")).toBe(true);
    await user.click(await screen.findByRole("button", { name: "Clear Aarav Joshi" }));
    // the search is open and has the focus; no chart is drawn and nothing was reset
    const search = await screen.findByRole("combobox", { name: "Centred on" });
    await waitFor(() => expect(search).toHaveFocus());
    expect(screen.getByText(/Search for anyone you can see in this tree/)).toBeInTheDocument();
    expect(screen.getByText("Choose a person to centre the chart on.")).toBeInTheDocument();
    expect(screen.queryByText("Ancestors of Aarav Joshi")).toBeNull();
    expect(screen.getByTestId("where").textContent).toBe("?chart=fan&root=");
  });

  it("searching and choosing a person centres the fan on them and shows their ancestors", async () => {
    serve();
    page("/?chart=fan&root=");
    const user = userEvent.setup();
    const search = await screen.findByRole("combobox", { name: "Centred on" });
    await user.type(search, "kamla");
    await user.click(await screen.findByRole("option", { name: /Kamla Joshi/ }));
    expect(await fan("Kamla Joshi")).toBe(true);
    expect(screen.getAllByText("Hari Tiwari").length).toBeGreaterThan(0); // her father, in the fan
    expect(screen.queryByText("Ancestors of Aarav Joshi")).toBeNull();
    expect(screen.getByTestId("where").textContent).toBe("?chart=fan&root=gm");
    // focus moves to the chosen person's clear button, not to the page body
    await waitFor(() => expect(screen.getByRole("button", { name: "Clear Kamla Joshi" })).toHaveFocus());
  });

  it("a person the viewer cannot see is never the centre: the search is offered instead", async () => {
    serve();
    page("/?chart=fan&root=hidden-1");
    expect(await screen.findByText(/isn.t visible to you/)).toHaveAttribute("role", "status");
    expect(screen.getByRole("combobox", { name: "Centred on" })).toBeInTheDocument();
    expect(screen.queryByText(/^Ancestors of/)).toBeNull();
  });
});
