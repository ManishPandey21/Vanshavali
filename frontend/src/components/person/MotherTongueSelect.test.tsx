import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { jsonResponse, renderWithProviders } from "../../test/utils";
import { MotherTongueSelect, emptyMotherTongue, motherTongueBody, motherTongueError, motherTongueFrom, type MotherTongueDraft } from "./MotherTongueSelect";

const term = (code: string, en: string, hi: string) => ({ code, label: en, labels: { en, hi }, aliases: [], status: "draft", origin: "global" });
const all = [term("bhojpuri", "Bhojpuri", "भोजपुरी"), term("hi", "Hindi", "हिन्दी"), term("ta", "Tamil", "तमिल")];
const vocab = (items: unknown[]) => ({ vocabulary: { key: "mother_tongue", description: "", version: 1, allows_custom: false, term_count: 162 }, items });

function Harness({ onChange, showErrors = false, initial = emptyMotherTongue() }: { onChange: (d: MotherTongueDraft) => void; showErrors?: boolean; initial?: MotherTongueDraft }) {
  const [v, setV] = useState(initial);
  return (
    <MotherTongueSelect
      value={v}
      showErrors={showErrors}
      onChange={(d) => {
        setV(d);
        onChange(d);
      }}
    />
  );
}

describe("MotherTongueSelect (ADR-0041)", () => {
  it("lists the languages on focus, searches and keeps the chosen entry with its label", async () => {
    const fetchMock = vi.fn((url: RequestInfo | URL) => {
      const q = new URL(String(url), "http://x").searchParams.get("q") ?? "";
      return Promise.resolve(jsonResponse(vocab(all.filter((t) => t.label.toLowerCase().startsWith(q.toLowerCase())))));
    });
    vi.stubGlobal("fetch", fetchMock);
    const onChange = vi.fn();
    renderWithProviders(<Harness onChange={onChange} />);
    const box = screen.getByRole("combobox", { name: "Mother tongue" });
    await userEvent.click(box);
    expect(await screen.findByRole("option", { name: /Bhojpuri/ })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Other (language not listed)" })).toBeInTheDocument();
    await userEvent.type(box, "Tam");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/trees/tree-1/vocabularies/mother_tongue?q=Tam"), expect.anything()));
    await userEvent.click(await screen.findByRole("option", { name: /^Tamil/ }));
    const last = onChange.mock.lastCall![0] as MotherTongueDraft;
    expect(motherTongueBody(last)).toEqual({ mother_tongue: "Tamil", mother_tongue_code: "ta" });
    expect(box).toHaveValue("Tamil");
  });

  it("Other asks for the language's name, starting from what was typed", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(jsonResponse(vocab([])))));
    const onChange = vi.fn();
    renderWithProviders(<Harness onChange={onChange} />);
    const box = screen.getByRole("combobox", { name: "Mother tongue" });
    await userEvent.type(box, "Kurmali");
    await userEvent.click(await screen.findByRole("option", { name: "Other (language not listed)" }));
    const name = screen.getByLabelText("Name of the language");
    expect(name).toHaveValue("Kurmali");
    await userEvent.clear(name);
    await userEvent.type(name, "Kudmali");
    expect(motherTongueBody(onChange.mock.lastCall![0])).toEqual({ mother_tongue: "Kudmali", mother_tongue_code: null });
  });

  it("explains a typed but unchosen language and an empty Other", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(jsonResponse(vocab([])))));
    renderWithProviders(<Harness onChange={() => undefined} showErrors initial={{ query: "Tam", code: null, other: false, otherText: "" }} />);
    expect(screen.getByRole("combobox", { name: "Mother tongue" })).toHaveAccessibleDescription(/Choose a language from the list, or choose Other/);
    expect(motherTongueError({ query: "", code: null, other: true, otherText: " " })).toBe("motherTongue.err.otherRequired");
    expect(motherTongueError(emptyMotherTongue())).toBeNull();
  });

  it("falls back to a plain field when the list service is unavailable (no static list)", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(jsonResponse({ error: { code: "not_found", message: "off" } }, 404))));
    const onChange = vi.fn();
    renderWithProviders(<Harness onChange={onChange} />);
    const field = await screen.findByRole("textbox", { name: "Mother tongue" });
    await userEvent.type(field, "Hindi");
    expect(motherTongueBody(onChange.mock.lastCall![0])).toEqual({ mother_tongue: "Hindi", mother_tongue_code: null });
  });

  it("starts from a stored value", () => {
    expect(motherTongueFrom("Tamil", "ta")).toEqual({ query: "Tamil", code: "ta", other: false, otherText: "" });
    expect(motherTongueFrom("Kurmali", null)).toEqual({ query: "", code: null, other: true, otherText: "Kurmali" });
    expect(motherTongueFrom(null, null)).toEqual(emptyMotherTongue());
  });
  it.each([motherTongueFrom("Tamil", "ta"), { query: "Tam", code: null, other: false, otherText: "" }])("preserves the active label as Other during a vocabulary outage", async (initial) => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(jsonResponse({ error: { code: "unavailable", message: "offline" } }, 503))));
    const onChange = vi.fn();
    renderWithProviders(<Harness onChange={onChange} initial={initial} showErrors />);
    const field = await screen.findByRole("textbox", { name: "Mother tongue" });
    expect(field).toHaveValue(initial.query);
    await waitFor(() => expect(motherTongueBody(onChange.mock.lastCall![0])).toEqual({ mother_tongue: initial.query, mother_tongue_code: null }));
    expect(motherTongueError(onChange.mock.lastCall![0])).toBeNull();
    await userEvent.clear(field);
    expect(motherTongueError(onChange.mock.lastCall![0])).toBeNull();
    expect(motherTongueBody(onChange.mock.lastCall![0])).toEqual({ mother_tongue: null, mother_tongue_code: null });
  });

});
