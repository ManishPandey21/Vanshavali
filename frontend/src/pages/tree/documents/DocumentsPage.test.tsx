import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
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
    // the title filter is a search box; browser form history would offer unrelated values
    expect(screen.getByRole("searchbox", { name: "Search titles" })).toHaveAttribute("autocomplete", "off");
    expect(await screen.findByText("No documents")).toBeInTheDocument();
  });
});
