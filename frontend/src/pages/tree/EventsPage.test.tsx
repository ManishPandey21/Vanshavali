import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { jsonResponse, renderWithProviders } from "../../test/utils";
import { EventsPage } from "./EventsPage";

describe("EventsPage filters", () => {
  it("says when the default 'important only' filter hides events, and resets to everything", async () => {
    const fetchMock = vi.fn((_url: RequestInfo | URL) => Promise.resolve(jsonResponse({ items: [], next_cursor: null })));
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<EventsPage />, { route: "/t/tree-1/events" });

    expect(await screen.findByText("No events match these filters")).toBeInTheDocument();
    expect(screen.getByText(/Showing important events only/)).toBeInTheDocument();
    expect(screen.queryByText("No life events found")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Show all events" }));
    expect(screen.getByRole("checkbox", { name: "Important events only" })).not.toBeChecked();
    await waitFor(() => expect(screen.getByText("No life events found")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Show all events" })).not.toBeInTheDocument();
    const last = new URL(String(fetchMock.mock.calls.at(-1)![0]), "http://x");
    expect(last.searchParams.has("important_only")).toBe(false);
  });
});
