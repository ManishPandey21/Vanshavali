import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { GraphOut } from "../../api/types";
import { renderWithProviders, jsonResponse } from "../../test/utils";
import * as client from "../../api/client";
import { TreeChart } from "../tree/TreeChart";
import { ChartFrame } from "./ChartFrame";

it("exports the whole family tree, not a toolbar icon and not only the part on screen", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ id: "viewer" })));
  const save = vi.spyOn(client, "saveBlob").mockImplementation(() => {});
  const ids = Array.from({ length: 300 }, (_, i) => `child-${i}`);
  const graph = {
    root_id: "P", direction: "descendants", depth: 1, truncated: false, unions: [],
    nodes: ["P", ...ids].map((id) => ({ id, generation: id === "P" ? 0 : 1, person: { id, display_name: id, profile_status: "unknown", sex_at_birth: null } })),
    edges: ids.map((target) => ({ source: "P", target, type: "biological_parent" })),
  } as unknown as GraphOut;
  const { container } = renderWithProviders(
    <ChartFrame title="Family tree" filename="tree">
      <TreeChart graph={graph} onOpen={() => {}} collapsed={new Set()} onToggleCollapse={() => {}} />
    </ChartFrame>,
  );
  const zoomIn = screen.getByRole("button", { name: "Zoom in" });
  for (let i = 0; i < 12; i++) fireEvent.click(zoomIn);
  expect(container.querySelectorAll("[data-node]").length).toBeLessThan(300);
  fireEvent.click(screen.getByRole("button", { name: /SVG/ }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  const [blob, name] = save.mock.calls[0];
  expect(name).toBe("tree.svg");
  const file = await new Promise<string>((r) => { const f = new FileReader(); f.onload = () => r(String(f.result)); f.readAsText(blob); });
  for (const id of ["P", "child-0", "child-299"]) expect(file).toContain(`>${id}<`);
  expect(file).toMatch(/viewBox="-24 -76 \d+/);
  expect(file).not.toMatch(/scale\(/);
  // the page itself is as it was
  expect(container.querySelector("svg[aria-describedby]")!.hasAttribute("viewBox")).toBe(false);
});
