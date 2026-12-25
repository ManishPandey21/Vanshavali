import { describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { UnionOut } from "../../../api/types";
import { attested, jsonResponse, renderWithProviders } from "../../../test/utils";
import { useFamily } from "../../../api/hooks/people";
import { AddRelativeDialog } from "./AddRelativeDialog";

const anchor = { id: "anchor-1", display_name: "Ramesh Sharma", profile_status: "living" as const, sex_at_birth: "male" as const };
const unions: UnionOut[] = [
  {
    relationship: {
      id: "union-1",
      person_a_id: "anchor-1",
      person_b_id: "wife-1",
      type: "spouse",
      subtype: null,
      lineage: null,
      union_id: null,
      start_date: null,
      end_date: null,
      union_order: 1,
      legal_status: null,
      notes: null,
      evidence_status: "USER_ASSERTION",
      confidence: "unknown",
    },
    partner: { person: { id: "wife-1", display_name: "Sunita Sharma", profile_status: "living", sex_at_birth: "female" } },
    children: [],
  },
];

describe("AddRelativeDialog", () => {
  it("asks for the family-data confirmation before showing the new-person form", async () => {
    const fetchMock = vi.fn((url: RequestInfo | URL) =>
      Promise.resolve(
        String(url).includes("/attestation")
          ? jsonResponse({ attested: false, current_version: "v1", attestation: null })
          : jsonResponse({ kind: "family_data", version: "v1", language: "en", text: "I agree to add my family members' names to this private tree, and I confirm I have their permission to do so." }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<AddRelativeDialog anchor={anchor} relation="parent" unions={[]} onClose={() => undefined} />);
    const box = await screen.findByRole("checkbox", { name: /I confirm I have their permission/ });
    expect(box).not.toBeChecked();
    expect(screen.queryByRole("group", { name: "Name 1" })).not.toBeInTheDocument();
  });

  it("posts a new child linked to the chosen union", async () => {
    document.cookie = "vsh_csrf=csrf-token";
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ person: { id: "c1", display_name: "Aarav Sharma", profile_status: "living", sex_at_birth: "male" }, relationships: [] }, 201),
    );
    vi.stubGlobal("fetch", vi.fn(attested(fetchMock)));
    const onClose = vi.fn();
    renderWithProviders(<AddRelativeDialog anchor={anchor} relation="child" unions={unions} onClose={onClose} />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("Which union?")).toHaveValue("union-1");
    const name1 = await within(dialog).findByRole("group", { name: "Name 1" });
    await userEvent.type(within(name1).getByLabelText("Given name"), "Aarav");
    await userEvent.type(within(name1).getByLabelText("Surname / family name"), "Sharma");
    await userEvent.selectOptions(within(dialog).getByLabelText("Sex at birth"), "male");
    await userEvent.selectOptions(within(dialog).getByLabelText("Living status"), "living");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add child" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls.find(([u]) => String(u).includes("/relatives"))!;
    expect(url).toBe("/api/v1/trees/tree-1/people/anchor-1/relatives");
    expect(init.method).toBe("POST");
    expect(init.headers["X-CSRF-Token"]).toBe("csrf-token");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({
      relation: "child",
      relationship_type: "biological_parent",
      union_id: "union-1",
      new_person: {
        profile_status: "living",
        sex_at_birth: "male",
        names: [{ given_name: "Aarav", surname: "Sharma", is_preferred: true, type: "birth" }],
      },
    });
    expect(body.existing_person_id).toBeUndefined();
    // No birth details were entered, so none are sent (nothing invented).
    expect(body.new_person.birth).toBeUndefined();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("does not submit a new person without any name", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", vi.fn(attested(fetchMock)));
    renderWithProviders(<AddRelativeDialog anchor={anchor} relation="parent" unions={[]} onClose={() => undefined} />);
    await screen.findByRole("group", { name: "Name 1" });
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Add parent" }));
    expect(await screen.findByText(/Enter at least a given name/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts a spouse with a year-only marriage date", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ person: anchor, relationships: [] }, 201));
    vi.stubGlobal("fetch", vi.fn(attested(fetchMock)));
    renderWithProviders(<AddRelativeDialog anchor={anchor} relation="spouse" unions={[]} onClose={() => undefined} />);
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(await within(dialog).findByRole("group", { name: "Name 1" })).getByLabelText("Given name"), "Sunita");
    const marriage = within(dialog).getByRole("group", { name: "Date of marriage / start of union" });
    await userEvent.selectOptions(within(marriage).getByLabelText("How precise is this date?"), "year_only");
    await userEvent.type(within(marriage).getByLabelText(/^Year/), "1995");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add spouse" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ relation: "spouse", relationship_type: "spouse", start_date: { calendar: "gregorian", precision: "year_only", year: 1995 } });
  });

  describe("a brother or sister", () => {
    const father = { id: "dad", display_name: "Mohan Sharma", profile_status: "deceased", sex_at_birth: "male" };
    const mother = { id: "mum", display_name: "Sita Sharma", profile_status: "living", sex_at_birth: "female" };
    const born = (person: unknown) => ({ person, hidden: !person, relationship_id: "r", relationship_type: "biological_parent" });
    const open = (parents: unknown[], union = true) => {
      const saved = vi.fn();
      const empty = { siblings: [], unions: [], other_children: [] };
      vi.stubGlobal("fetch", vi.fn(attested(async (url: RequestInfo | URL, init?: RequestInit) => {
        const u = String(url);
        if (u.includes("/people/anchor-1/family")) return jsonResponse({ ...empty, person: anchor, parents });
        if (u.includes("/people/dad/family")) return jsonResponse({ ...empty, person: father, parents: [], unions: union ? [{ relationship: { id: "wedding" }, partner: { person: mother }, children: [] }] : [] });
        if (init?.method === "POST" && u.endsWith("/relatives")) {
          saved(u.split("/people/")[1], JSON.parse(String(init.body)));
          return jsonResponse({ person: { id: "s", display_name: "Leela" }, relationships: [] }, 201);
        }
        return jsonResponse({ items: [], next_cursor: null });
      })));
      renderWithProviders(<AddRelativeDialog anchor={anchor} relation="sibling" unions={[]} onClose={() => undefined} />);
      return saved;
    };
    const save = async () => {
      const name = await screen.findByRole("group", { name: "Name 1" });
      await userEvent.type(within(name).getByLabelText("Given name"), "Leela");
      await userEvent.click(screen.getByRole("button", { name: "Add brother or sister" }));
    };

    it("is saved as a child of the recorded parents and their marriage, and says so", async () => {
      const saved = open([born(father), born(mother)]);
      expect(await screen.findByTestId("sibling-parents")).toHaveTextContent("Child of Mohan Sharma and Sita Sharma");
      await save();
      await waitFor(() => expect(saved).toHaveBeenCalledWith("dad/relatives", expect.objectContaining({ relation: "child", relationship_type: "biological_parent", union_id: "wedding" })));
    });

    it("names the other parent where no marriage is recorded, or only the one the family chooses", async () => {
      const saved = open([born(father), born(mother)], false);
      await save();
      await waitFor(() => expect(saved).toHaveBeenCalledWith("dad/relatives", expect.objectContaining({ relation: "child", other_parent_id: "mum" })));
      await userEvent.click(screen.getByRole("radio", { name: "Child of Sita Sharma only" }));
      expect(screen.getByTestId("sibling-parents")).toHaveTextContent("Child of Sita Sharma only");
      await userEvent.click(screen.getByRole("button", { name: "Add brother or sister" }));
      await waitFor(() => expect(saved).toHaveBeenCalledTimes(2));
      expect(saved.mock.calls[1][0]).toBe("mum/relatives");
      expect(saved.mock.calls[1][1]).not.toHaveProperty("other_parent_id");
    });

    it("is linked directly when no parent is recorded, or one is hidden from the reader", async () => {
      for (const parents of [[], [born(father), born(null)]]) {
        const saved = open(parents);
        await save();
        await waitFor(() => expect(saved).toHaveBeenCalledWith("anchor-1/relatives", expect.objectContaining({ relation: "sibling" })));
        expect(screen.queryByTestId("sibling-parents")).not.toBeInTheDocument();
        cleanup();
      }
    });

    it("never turns a husband, wife or parent into a child when the family is already in the cache", async () => {
      function Page({ relation }: { relation: "spouse" | "parent" | "child" }) {
        const family = useFamily("tree-1", "anchor-1");
        return family.data ? <AddRelativeDialog anchor={anchor} relation={relation} unions={[]} onClose={() => undefined} /> : null;
      }
      for (const relation of ["spouse", "parent", "child"] as const) {
        open([born(father), born(mother)]);
        const saved = vi.fn();
        const answer = globalThis.fetch;
        vi.stubGlobal("fetch", vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
          if (init?.method === "POST" && String(url).endsWith("/relatives")) saved(String(url).split("/people/")[1], JSON.parse(String(init.body)).relation);
          return answer(url, init);
        }));
        cleanup();
        renderWithProviders(<Page relation={relation} />);
        const name = await screen.findByRole("group", { name: "Name 1" });
        expect(screen.queryByTestId("sibling-parents")).not.toBeInTheDocument();
        await userEvent.type(within(name).getByLabelText("Given name"), "Leela");
        await userEvent.click(screen.getByRole("button", { name: `Add ${relation}` }));
        await waitFor(() => expect(saved).toHaveBeenCalledWith("anchor-1/relatives", relation));
        cleanup();
      }
    });
  });
});
