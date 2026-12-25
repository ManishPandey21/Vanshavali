import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import App from "../../App";
import { jsonResponse, renderWithProviders } from "../../test/utils";

const person = (id: string, display_name: string, sex_at_birth: string) => ({ id, display_name, sex_at_birth, profile_status: "deceased", names: [], redacted_fields: [] });
const suresh = person("p1", "Suresh Sharma", "male");
const kamala = person("p2", "Kamala Sharma", "female");
const ramesh = person("p3", "Ramesh Sharma", "male");
const related = (p: object | null) => ({ relationship_id: "r", person: p, subtype: "biological", status: "CONFIRMED" });
const family = { person: suresh, parents: [], siblings: [], other_children: [], unions: [{ union_id: "u", union_type: "marriage", status: "married", partner: related(kamala), children: [related(ramesh), related(null)] }] };

function stub(tree: object | null, extra: Record<string, object> = {}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const missing = jsonResponse({ error: { code: "not_found", message: "Not found" } }, 404);
      if (url.endsWith("/auth/me")) return jsonResponse({ error: { code: "unauthenticated", message: "x" } }, 401);
      const hit = Object.entries(extra).find(([end]) => url.includes(end));
      if (hit) return jsonResponse(hit[1]);
      if (url.endsWith("/public/trees/sharma") && tree) return jsonResponse(tree);
      return missing;
    }),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("public family page", () => {
  const people = { items: [suresh, kamala, ramesh], next_cursor: null };

  it("shows a small tree of the shared people, each opening their page, and invites the visitor to start one", async () => {
    stub({ name: "Sharma family", slug: "sharma", start_person_id: "p1" }, { "/people/p1/family": family, "/trees/sharma/people": people });
    renderWithProviders(<App />, { tree: null, route: "/p/sharma" });
    expect(await screen.findByRole("heading", { level: 1, name: "Sharma family" })).toBeInTheDocument();
    const tree = await screen.findByRole("region", { name: "The family of Suresh Sharma" });
    expect(within(tree).getAllByRole("link").map((a) => a.textContent)).toEqual([
      expect.stringContaining("Suresh Sharma"),
      expect.stringMatching(/Kamala Sharma.*Wife/),
      expect.stringMatching(/Ramesh Sharma.*Son/),
    ]);
    // a relative the server withheld (person: null) is not hinted at
    expect(within(tree).queryByText(/private|hidden|unknown/i)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start your own tree" })).toHaveAttribute("href", "/about#plant");
  });

  it("asks for no family when nobody is shared yet", async () => {
    stub({ name: "Sharma family", slug: "sharma", start_person_id: null }, { "/trees/sharma/people": { items: [], next_cursor: null } });
    renderWithProviders(<App />, { tree: null, route: "/p/sharma" });
    await screen.findByRole("heading", { level: 1, name: "Sharma family" });
    expect(screen.queryByRole("region", { name: /The family of/ })).not.toBeInTheDocument();
    expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).includes("/family"))).toBe(false);
  });

  it("gives an unavailable tree or person a heading, one plain answer and a way on", async () => {
    stub(null);
    for (const route of ["/p/none", "/p/none/people/p1"]) {
      const { unmount } = renderWithProviders(<App />, { tree: null, route });
      expect(await screen.findByRole("heading", { level: 1, name: "This family page is not available" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "See what Vanshavali is" })).toHaveAttribute("href", "/about");
      unmount();
    }
  });
});
