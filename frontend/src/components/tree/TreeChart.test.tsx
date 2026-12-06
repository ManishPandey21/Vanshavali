import { afterEach, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { TreeChart } from "./TreeChart";
import { jsonResponse, renderWithProviders } from "../../test/utils";
import type { GraphOut } from "../../api/types";

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

it("keeps focused-view spouses connected after a saved vertical card move", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ id: "viewer" })));
  localStorage.setItem("vsh-layout:viewer:focused", JSON.stringify({ B: { x: 208, y: 132 } }));
  const graph: GraphOut = {
    root_id: "A", direction: "descendants", depth: 1, truncated: false,
    nodes: ["A", "B"].map((id) => ({ id, generation: 0, partner: id === "B", person: { id, display_name: id, profile_status: "unknown", sex_at_birth: null } })),
    edges: [], unions: [{ a: "A", b: "B", type: "spouse" }],
  };
  const { container } = renderWithProviders(<TreeChart graph={graph} layoutKey="focused" collapsed={new Set()} onToggleCollapse={vi.fn()} onOpen={vi.fn()} />);
  await waitFor(() => expect(container.querySelector('[data-id="B"]')).toHaveAttribute("transform", "translate(208,132)"));
  const union = container.querySelector('path[stroke="#b4441c"]');
  expect(union).toHaveAttribute("d", "M184,34 C196,34 196,166 208,166");
});
