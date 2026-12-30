import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { jsonResponse, renderWithProviders } from "../../test/utils";
import { PostalAddressFields, postalLine, type PostalDraft } from "./PostalAddressFields";
import type { GeoUnitOut } from "../../api/types";

const snapshot = { id: "2026-05", activated_at: null, attribution: "Source: India Post" };
const up: GeoUnitOut = { level: "state", lgd_code: "9", name_en: "Uttar Pradesh", name_local: "उत्तर प्रदेश", local_script: "Deva", sub_district_label: "tehsil", state_code: "9", ancestors: [] };
const lucknow: GeoUnitOut = { level: "district", lgd_code: "162", name_en: "Lucknow", name_local: "लखनऊ", local_script: "Deva", parent_level: "state", parent_lgd_code: "9", state_code: "9", district_code: "162", sub_district_label: "tehsil", ancestors: [up] };

const empty: PostalDraft = { building: "", street: "", landmark: "", locality: "", subDistrict: "", district: "", state: "", postal: "", country: "IN", gramPanchayat: "", postOffice: "" };

function stubPin() {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), "http://localhost");
    if (url.pathname.endsWith("/geo/pincodes/226010"))
      return Promise.resolve(jsonResponse({ pincode: "226010", offices: [{ office_name: "Gomti Nagar S.O", district_lgd_code: "162", district_name: "Lucknow", state_name: "Uttar Pradesh" }, { office_name: "Vibhuti Khand B.O", district_lgd_code: "162" }], states: [up], districts: [lucknow], sub_districts: [], snapshot }));
    return Promise.resolve(jsonResponse({ error: { code: "not_found", message: "Not found" } }, 404));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function Harness({ initial, onDraft }: { initial: PostalDraft; onDraft: (d: PostalDraft) => void }) {
  const [d, setD] = useState(initial);
  return (
    <PostalAddressFields
      value={d}
      onChange={(patch) => setD((old) => {
        const next = { ...old, ...patch };
        onDraft(next);
        return next;
      })}
    />
  );
}

describe("PostalAddressFields", () => {
  it("lists India Post's offices for a PIN and fills the post office, district and state", async () => {
    stubPin();
    const onDraft = vi.fn();
    renderWithProviders(<Harness initial={empty} onDraft={onDraft} />);
    await userEvent.type(screen.getByLabelText("PIN code"), "226010");
    const office = await screen.findByRole("button", { name: /Use Gomti Nagar S\.O post office \(Lucknow, Uttar Pradesh\)/ });
    expect(screen.getByText(/from India Post/)).toBeInTheDocument();
    await userEvent.click(office);
    expect(onDraft).toHaveBeenLastCalledWith(expect.objectContaining({ postOffice: "Gomti Nagar S.O", district: "Lucknow", state: "Uttar Pradesh", postal: "226010" }));
    expect(office).toHaveAttribute("aria-pressed", "true");
    // never a village, street or house
    const last = onDraft.mock.lastCall![0] as PostalDraft;
    expect(last.locality).toBe("");
    expect(last.building).toBe("");
  });

  it("never overwrites what was typed, and offers India Post's value instead", async () => {
    stubPin();
    const onDraft = vi.fn();
    renderWithProviders(<Harness initial={{ ...empty, district: "Lakhnau", state: "Uttar Pradesh" }} onDraft={onDraft} />);
    await userEvent.type(screen.getByLabelText("PIN code"), "226010");
    await userEvent.click(await screen.findByRole("button", { name: /Use Gomti Nagar S\.O/ }));
    expect(screen.getByLabelText("District")).toHaveValue("Lakhnau");
    expect(screen.getByText(/India Post gives "Lucknow"/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Use India Post's" }));
    expect(screen.getByLabelText("District")).toHaveValue("Lucknow");
  });

  it("keeps the PIN to digits, explains a malformed one and does not look up outside India", async () => {
    const fetchMock = stubPin();
    renderWithProviders(<Harness initial={empty} onDraft={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("PIN code"), "0a12345");
    expect(screen.getByLabelText("PIN code")).toHaveValue("012345");
    expect(screen.getByText(/does not start with 0/)).toBeInTheDocument();
    const country = screen.getByLabelText("Country code");
    await userEvent.clear(country);
    await userEvent.type(country, "GB");
    expect(screen.getByLabelText("Postal code")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining("/geo/pincodes/"), expect.anything());
  });

  it("writes one readable line for an address", () => {
    expect(postalLine({ building: "Flat 4B", street: "Shanti Marg", locality: "Gomti Nagar", district: "Lucknow", state: "Uttar Pradesh", postal_code: "226010" })).toBe("Flat 4B, Shanti Marg, Gomti Nagar, Lucknow, Uttar Pradesh, 226010");
  });
});
