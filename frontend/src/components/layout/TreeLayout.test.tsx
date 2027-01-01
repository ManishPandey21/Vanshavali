import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { jsonResponse, makeTree, renderWithProviders } from "../../test/utils";
import { TreeLayout } from "./TreeLayout";

function renderAt(path: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => (String(url).includes("/auth/me") ? jsonResponse({ id: "u-1", display_name: "Asha Rao", email: "asha@example.com" }) : String(url).includes("/trees/tree-1") ? jsonResponse(makeTree()) : jsonResponse({}))),
  );
  renderWithProviders(
    <Routes>
      <Route path="/t/:treeId" element={<TreeLayout />}>
        <Route path="*" element={<p>page content</p>} />
        <Route index element={<p>page content</p>} />
      </Route>
    </Routes>,
    { tree: null, route: path },
  );
}

describe("mobile bottom navigation", () => {
  it("marks “More” as the current item when the page lives behind it (audit-2026-09: known issue)", async () => {
    renderAt("/t/tree-1/places");
    await screen.findByText("page content");
    const bar = screen.getByRole("navigation", { name: "Main sections" });
    const more = bar.querySelector("button[aria-haspopup='dialog']");
    expect(more).toHaveAttribute("aria-current", "true");
    expect(bar.querySelector("a[aria-current='page']")).toBeNull();
  });

  it("leaves “More” alone when a main tab is current", async () => {
    renderAt("/t/tree-1/people/p-1");
    await screen.findByText("page content");
    const bar = screen.getByRole("navigation", { name: "Main sections" });
    expect(bar.querySelector("button[aria-haspopup='dialog']")).not.toHaveAttribute("aria-current");
    expect(bar.querySelector("a[aria-current='page']")).toHaveTextContent("People");
  });
});

describe("Jyotish Kundli link", () => {
  it("opens Hora in a new tab from the sidebar, with nothing from the tree in the address", async () => {
    vi.stubEnv("VITE_HORA_URL", "https://hora.vanshavali.app");
    renderAt("/t/tree-1/people");
    await screen.findByText("page content");
    const sidebar = screen.getAllByRole("navigation", { name: "Tree navigation" })[0]!;
    const link = within(sidebar).getByRole("link", { name: /Jyotish Kundli/ });
    expect(link).toHaveAttribute("href", "https://hora.vanshavali.app/");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    vi.unstubAllEnvs();
  });

  it("is left out when no safe Hora address is built in", async () => {
    vi.stubEnv("VITE_HORA_URL", "off");
    renderAt("/t/tree-1/people");
    await screen.findByText("page content");
    expect(screen.queryByRole("link", { name: /Jyotish Kundli/ })).not.toBeInTheDocument();
    vi.unstubAllEnvs();
  });
});
