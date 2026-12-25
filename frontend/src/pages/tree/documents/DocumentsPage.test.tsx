import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { jsonResponse, renderWithProviders } from "../../../test/utils";
import { DocumentsPage } from "./DocumentsPage";

describe("DocumentsPage", () => {
  it("is headed Documents, like the navigation, not the upload form's Title label", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: RequestInfo | URL) =>
        Promise.resolve(jsonResponse(String(url).includes("/properties") ? [] : { items: [], next_cursor: null })),
      ),
    );
    renderWithProviders(<DocumentsPage />, { route: "/t/tree-1/documents" });
    expect(screen.getByRole("heading", { level: 1, name: "Documents" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Title" })).not.toBeInTheDocument();
    expect(await screen.findByText("No documents")).toBeInTheDocument();
    // nothing to filter yet (audit item 45), but a manager can still open the recycle bin
    expect(screen.queryByRole("searchbox", { name: "Search titles" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show recycle bin" }));
    expect(screen.getByRole("checkbox", { name: "Show recycle bin" })).toBeChecked();
    // the title filter is a search box; browser form history would offer unrelated values
    expect(screen.getByRole("searchbox", { name: "Search titles" })).toHaveAttribute("autocomplete", "off");
    await userEvent.click(await screen.findByRole("button", { name: "Show all documents" }));
    expect(await screen.findByText("No documents")).toBeInTheDocument();
  });
});
