import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { jsonResponse, makeTree, renderWithProviders } from "../../test/utils";
import { HeritageProfile } from "./HeritageProfile";

const categories = {
  vocabulary: { key: "government_category", description: "", version: 1, allows_custom: false, term_count: 4 },
  items: ["General", "OBC", "SC", "ST"].map((label) => ({ code: label.toLowerCase(), label, labels: { en: label, hi: label }, aliases: [], status: "draft", origin: "global" })),
};
const empty = { subject_type: "person", subject_id: "p1", attributes: [], withheld_attributes: [] };
const assertion = (attribute: string, value_text: string) => ({
  id: `a-${attribute}`,
  subject_type: "person",
  person_id: "p1",
  branch_id: null,
  attribute,
  value_text,
  value_json: null,
  place_id: null,
  value_status: "known",
  evidence_status: "USER_ASSERTION",
  confidence: "UNKNOWN",
  is_preferred: true,
  privacy_level: null,
  notes: null,
  citation_count: 0,
  created_by: null,
  created_at: "2026-12-01T00:00:00Z",
});

function stub(profile: unknown = empty) {
  const fetchMock = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "POST") return Promise.resolve(jsonResponse(assertion("government_category", ""), 201));
    if (String(url).includes("/vocabularies/government_category")) return Promise.resolve(jsonResponse(categories));
    return Promise.resolve(jsonResponse(profile));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("Social classification (ADR-0036)", () => {
  it("is closed and unprompted until opened, then offers the six optional details with nothing selected", async () => {
    stub();
    renderWithProviders(<HeritageProfile subject={{ kind: "person", id: "p1" }} canWrite />);
    const toggle = await screen.findByRole("button", { name: /Social classification/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    // none of the six is prompted for among the "not yet recorded" chips
    expect(screen.queryByRole("button", { name: "+ Community" })).toBeNull();
    expect(screen.queryByRole("button", { name: "+ Gotra" })).toBeNull();
    expect(screen.queryByRole("button", { name: "+ Government category" })).toBeNull();
    await userEvent.click(toggle);
    expect(screen.getByText(/You never have to fill this in/)).toBeVisible();
    for (const label of ["Community", "Sub-community / regional tradition", "Lineage / Vansh", "Gotra", "Clan / Kul", "Government category"]) {
      expect(screen.getByRole("button", { name: `+ ${label}` })).toBeVisible();
    }
  });

  it("opens by itself when something is already recorded there", async () => {
    stub({ ...empty, attributes: [{ attribute: "community", preferred: assertion("community", "Our community"), alternatives: [], disputed: false }] });
    renderWithProviders(<HeritageProfile subject={{ kind: "person", id: "p1" }} canWrite />);
    expect(await screen.findByText("Our community")).toBeVisible();
    expect(screen.getByRole("button", { name: /Social classification/ })).toHaveAttribute("aria-expanded", "true");
  });

  it("records the government category from a closed list, with no default and 'Prefer not to say'", async () => {
    document.cookie = "vsh_csrf=csrf-token";
    const fetchMock = stub();
    renderWithProviders(<HeritageProfile subject={{ kind: "person", id: "p1" }} canWrite />);
    await userEvent.click(await screen.findByRole("button", { name: /Social classification/ }));
    await userEvent.click(screen.getByRole("button", { name: "+ Government category" }));
    const dialog = await screen.findByRole("dialog");
    const select = within(dialog).getByLabelText("Government category", { selector: "select" }) as HTMLSelectElement;
    await waitFor(() => expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Not selected", "General", "OBC", "SC", "ST", "Prefer not to say"]));
    expect(select.value).toBe(""); // nothing pre-selected
    // saving with nothing chosen records nothing
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/Choose a category/);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
    await userEvent.selectOptions(select, "Prefer not to say");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true));
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST")!;
    expect(JSON.parse(String(post[1]!.body))).toMatchObject({ attribute: "government_category", value_status: "withheld", value_text: null, value_json: null });
  });

  it("does not offer the category to someone who may not edit the person, or on a branch", async () => {
    stub();
    const { unmount } = renderWithProviders(<HeritageProfile subject={{ kind: "person", id: "p1" }} canWrite />, {
      tree: makeTree({ my_permissions: ["tree.read", "assertion.write"] }),
    });
    await userEvent.click(await screen.findByRole("button", { name: /Social classification/ }));
    expect(screen.getByRole("button", { name: "+ Community" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "+ Government category" })).toBeNull();
    unmount();
    renderWithProviders(<HeritageProfile subject={{ kind: "branch", id: "b1" }} canWrite />);
    await screen.findByRole("button", { name: "+ Gotra" }); // a branch keeps its heritage chips
    expect(screen.queryByRole("button", { name: /Social classification/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "+ Government category" })).toBeNull();
  });
});
