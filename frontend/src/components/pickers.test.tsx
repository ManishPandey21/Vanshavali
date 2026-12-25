import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { jsonResponse, renderWithProviders } from "../test/utils";
import { PersonPicker } from "./pickers";

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("never offers the list of an earlier text: it would change under the finger and give the wrong person", async () => {
  const person = (id: string, display_name: string) => ({ id, display_name, profile_status: "deceased" });
  let answer: (() => void) | undefined;
  vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => {
    const q = new URL(String(input), "http://x").searchParams.get("q");
    if (!q) return Promise.resolve(jsonResponse({ items: [person("ram", "Ram Sharma"), person("aarav", "Aarav Sharma")], next_cursor: null }));
    return new Promise<Response>((done) => {
      answer = () => done(jsonResponse({ items: [person("ramesh", "Ramesh Sharma"), person("ram", "Ram Sharma")], next_cursor: null }));
    });
  }));
  const chosen = vi.fn();
  renderWithProviders(<PersonPicker treeId="t1" label="Add a person" value={null} onChange={chosen} />);
  const box = screen.getByRole("combobox", { name: "Add a person" });
  fireEvent.focus(box);
  expect(await screen.findAllByRole("option")).toHaveLength(2);

  fireEvent.change(box, { target: { value: "Ram" } });
  expect(screen.queryAllByRole("option")).toHaveLength(0); // before the question is sent
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(answer).toBeDefined();
  expect(screen.queryAllByRole("option")).toHaveLength(0); // and until it is answered
  fireEvent.keyDown(box, { key: "ArrowDown" });
  fireEvent.keyDown(box, { key: "Enter" });
  expect(chosen).not.toHaveBeenCalled();

  await act(async () => answer!());
  fireEvent.mouseDown((await screen.findAllByRole("option"))[1]!);
  expect(chosen).toHaveBeenCalledWith(expect.objectContaining({ id: "ram" }));
});
