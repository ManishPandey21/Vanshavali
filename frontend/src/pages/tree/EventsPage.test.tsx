import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { jsonResponse, renderWithProviders } from "../../test/utils";
import { EventsPage } from "./EventsPage";

const birth = { id: "e1", type: "birth", date: { calendar: "gregorian", precision: "year_only", year: 1950 }, participants: [{ person_id: "p1", role: "principal", display_name: "Asha Verma" }], media_count: 0 };

describe("EventsPage filters", () => {
  it("shows no filters while there is nothing to filter (audit item 45)", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(jsonResponse({ items: [], next_cursor: null }))));
    renderWithProviders(<EventsPage />, { route: "/t/tree-1/events" });
    expect(await screen.findByText("No events yet")).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Filter life events" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show all events" })).not.toBeInTheDocument();
  });

  it("shows everything first, births included; a filter that hides events says so and can be undone", async () => {
    const fetchMock = vi.fn((url: RequestInfo | URL) => {
      const u = String(url);
      if (!/\/events(\?|$)/.test(u) && !u.includes("life-events")) return Promise.resolve(jsonResponse([]));
      return Promise.resolve(jsonResponse({ items: u.includes("important_only") ? [] : [birth], next_cursor: null }));
    });
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<EventsPage />, { route: "/t/tree-1/events" });
    expect(await screen.findByRole("link", { name: "Asha Verma" })).toBeInTheDocument();
    expect(new URL(String(fetchMock.mock.calls[0][0]), "http://x").searchParams.has("important_only")).toBe(false);

    await userEvent.click(screen.getByRole("checkbox", { name: "Important events only" }));
    expect(await screen.findByText("No events match these filters")).toBeInTheDocument();
    expect(screen.getByText(/Showing important events only/)).toBeInTheDocument();
    expect(screen.queryByText("No events yet")).not.toBeInTheDocument();
    // the filter that hides everything must stay in reach
    expect(screen.getByRole("checkbox", { name: "Important events only" })).toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Show all events" }));
    await waitFor(() => expect(screen.getByRole("link", { name: "Asha Verma" })).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Show all events" })).not.toBeInTheDocument();
  });
});
