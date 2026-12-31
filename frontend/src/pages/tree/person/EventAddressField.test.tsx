import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { attested, jsonResponse, renderWithProviders } from "../../../test/utils";
import type { EventOut } from "../../../api/types";
import { EventDialog } from "./EventDialog";

const home = {
  id: "a1",
  person_id: "p1",
  purpose: "current_residence",
  status: "current",
  is_primary_current: true,
  building: "Flat 4B, Shanti Apartments",
  street: "Vibhuti Khand",
  locality: "Gomti Nagar",
  district: "Lucknow",
  state: "Uttar Pradesh",
  country_code: "IN",
  postal_code: "226010",
  post_office: "Gomti Nagar S.O",
  revision: 1,
  source: "manual",
  created_at: "2026-12-30T00:00:00Z",
  updated_at: "2026-12-30T00:00:00Z",
};

function api({ addresses = 200 }: { addresses?: number } = {}) {
  const posts: { url: string; body: Record<string, unknown> }[] = [];
  const fetchMock = vi.fn(
    attested((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (method === "GET" && url.endsWith("/people/p1/addresses")) {
        if (addresses !== 200) return Promise.resolve(jsonResponse({ error: { code: "forbidden", message: "Forbidden" } }, addresses));
        return Promise.resolve(jsonResponse({ items: [home], next_cursor: null }));
      }
      if (method !== "GET") {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        posts.push({ url, body });
        return Promise.resolve(jsonResponse({ id: "e1", ...body }, url.includes("/addresses") ? 201 : 200));
      }
      return Promise.resolve(jsonResponse({ items: [], next_cursor: null }));
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return posts;
}

describe("House address on an event", () => {
  it("links one of the person's addresses to a new residence event", async () => {
    const posts = api();
    const user = userEvent.setup();
    renderWithProviders(<EventDialog personId="p1" event={null} initialType="residence" onClose={vi.fn()} />);
    const select = await screen.findByLabelText("Address");
    await user.selectOptions(select, "a1");
    // the option and the summary under it
    expect(screen.getAllByText(/Flat 4B, Shanti Apartments, Vibhuti Khand, Gomti Nagar, Lucknow, Uttar Pradesh, 226010/)).toHaveLength(2);
    expect(screen.getByText("Post office: Gomti Nagar S.O")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(posts.some((p) => p.url.endsWith("/events"))).toBe(true));
    const sent = posts.find((p) => p.url.endsWith("/events"))!.body;
    expect(sent.address_id).toBe("a1");
    expect(sent.type).toBe("residence");
  });

  it("adds a new address from the event with India Post's PIN lookup, not as the primary address", async () => {
    const posts = api();
    const user = userEvent.setup();
    renderWithProviders(<EventDialog personId="p1" event={null} initialType="marriage" onClose={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: "Add a new house address" }));
    const dialog = await screen.findByRole("dialog", { name: "Add address" });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByLabelText("PIN code")).toBeInTheDocument();
    expect(screen.getByLabelText("Use as primary current address")).not.toBeChecked();
    await user.type(screen.getByLabelText("Building or house"), "Sharma Bhawan");
    await user.click(screen.getByRole("button", { name: "Save address" }));
    await waitFor(() => expect(posts.some((p) => p.url.endsWith("/people/p1/addresses"))).toBe(true));
    const created = posts.find((p) => p.url.endsWith("/people/p1/addresses"))!.body;
    expect(created.building).toBe("Sharma Bhawan");
    expect(created.is_primary_current).toBe(false);
  });

  it("says when the address is hidden and offers nothing to change", async () => {
    api();
    const event = { id: "e1", type: "residence", participants: [{ person_id: "p1", role: "principal" }], redacted_fields: ["house_address"], address_id: null, address: null, revision: 1, is_preferred: true, evidence_status: "USER_ASSERTION", confidence: "unknown" } as unknown as EventOut;
    renderWithProviders(<EventDialog personId="p1" event={event} onClose={vi.fn()} />);
    expect(await screen.findByText("There is a house address on this event, but it is hidden from you.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add a new house address" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Address")).not.toBeInTheDocument();
  });

  it("explains when the editor cannot see the person's addresses", async () => {
    api({ addresses: 403 });
    renderWithProviders(<EventDialog personId="p1" event={null} initialType="residence" onClose={vi.fn()} />);
    expect(await screen.findByText(/You cannot see this person's addresses/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add a new house address" })).not.toBeInTheDocument();
  });
});
