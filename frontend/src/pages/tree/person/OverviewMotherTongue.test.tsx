import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PersonOut } from "../../../api/types";
import { jsonResponse, renderWithProviders } from "../../../test/utils";
import { EditDetailsDialog, OverviewTab } from "./OverviewTab";

const base: PersonOut = {
  id: "p1",
  display_name: "Asha Iyer",
  profile_status: "living",
  sex_at_birth: "female",
  is_protected: true,
  privacy_level: "TREE_MEMBERS",
  names: [],
  revision: 3,
  redacted_fields: [],
  can_edit: true,
  mother_tongue: "Tamil",
  mother_tongue_code: "ta",
};
const languages = {
  vocabulary: { key: "mother_tongue", description: "", version: 1, allows_custom: false, term_count: 2 },
  items: [{ code: "saurashtra", label: "Saurashtra", labels: { en: "Saurashtra", hi: "सौराष्ट्र" }, aliases: [], status: "draft", origin: "global" }],
};

function stub() {
  document.cookie = "vsh_csrf=csrf-token";
  const patches: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url).includes("/vocabularies/")) return Promise.resolve(jsonResponse(languages));
      if (init?.method === "PATCH") {
        patches.push(JSON.parse(String(init.body)));
        return Promise.resolve(jsonResponse({ ...base, ...patches.at(-1) }));
      }
      return Promise.resolve(jsonResponse({ items: [] }));
    }),
  );
  return patches;
}

describe("mother tongue on the profile (ADR-0041)", () => {
  it("is shown on the overview, and hidden behind a notice when private", () => {
    stub();
    const { unmount } = renderWithProviders(<OverviewTab person={base} />);
    expect(screen.getByText("Mother tongue").closest("div")).toHaveTextContent("Tamil");
    unmount();
    renderWithProviders(<OverviewTab person={{ ...base, can_edit: false, mother_tongue: null, mother_tongue_code: null, redacted_fields: ["heritage"] }} />);
    expect(screen.getByText("Mother tongue").closest("div")).not.toHaveTextContent("Tamil");
  });

  it("is changed from the list in Edit details, and only a change is sent", async () => {
    const patches = stub();
    const onClose = vi.fn();
    renderWithProviders(<EditDetailsDialog person={base} onClose={onClose} />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Email and phone numbers are kept on the Addresses & contacts tab.")).toBeInTheDocument();
    const box = within(dialog).getByRole("combobox", { name: "Mother tongue" });
    expect(box).toHaveValue("Tamil");

    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(patches[0]).not.toHaveProperty("mother_tongue"); // unchanged: not sent

    onClose.mockClear();
    await userEvent.clear(box);
    await userEvent.type(box, "Saur");
    await userEvent.click(await screen.findByRole("option", { name: /^Saurashtra/ }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(patches).toHaveLength(2));
    expect(patches[1]).toMatchObject({ expected_revision: 3, mother_tongue: "Saurashtra", mother_tongue_code: "saurashtra" });
  });

  it("can be cleared, and an unchosen typed language is not saved", async () => {
    const patches = stub();
    renderWithProviders(<EditDetailsDialog person={base} onClose={() => undefined} />);
    const dialog = screen.getByRole("dialog");
    const box = within(dialog).getByRole("combobox", { name: "Mother tongue" });
    await userEvent.clear(box);
    await userEvent.type(box, "Tam");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(box).toHaveAccessibleDescription(/Choose a language from the list/);
    expect(patches).toHaveLength(0);
    await userEvent.clear(box);
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toMatchObject({ mother_tongue: null, mother_tongue_code: null });
  });
});
