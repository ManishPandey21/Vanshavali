import { useQuery } from "@tanstack/react-query";
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../../api/client";
import i18n from "../../i18n";
import { jsonResponse, renderWithProviders } from "../../test/utils";
import { ErrorAlert } from "./feedback";

function Page() {
  const q = useQuery({ queryKey: ["x"], queryFn: () => api.get<{ name: string }>("/x") });
  return q.data ? <p>{q.data.name}</p> : <ErrorAlert error={q.error} />;
}

describe("ErrorAlert (audit item 56)", () => {
  afterEach(() => i18n.changeLanguage("en").then(() => undefined));

  it("says plainly that our side failed, and Try again loads the page", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("<html>", { status: 502 })).mockResolvedValue(jsonResponse({ name: "Kamala" }));
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<Page />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong on our side");
    expect(screen.queryByText(/502|Request failed/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Kamala")).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("offers no second try where trying again cannot help", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => jsonResponse({ error: { code: "forbidden", message: "You do not have permission to perform this action" } }, 403)));
    renderWithProviders(<Page />);
    expect(await screen.findByRole("alert")).toHaveTextContent("You don't have permission");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("a failed save keeps its own button, unless the form offers a safe retry", async () => {
    const lost = new ApiError(0, "network_error", "x");
    await i18n.changeLanguage("hi");
    const { unmount } = renderWithProviders(<ErrorAlert error={lost} />);
    expect(screen.getByRole("alert")).toHaveTextContent("सर्वर से संपर्क नहीं हो सका");
    expect(screen.queryByRole("button")).toBeNull();
    unmount();
    const again = vi.fn();
    renderWithProviders(<ErrorAlert error={lost} onRetry={again} />);
    fireEvent.click(screen.getByRole("button", { name: "फिर से कोशिश करें" }));
    expect(again).toHaveBeenCalled();
  });
});
