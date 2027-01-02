import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { useSearchParamInput } from "./useSearchParamInput";

function Probe({ onLocation }: { onLocation?: (search: string) => void }) {
  const { value, setValue, debounced, pending } = useSearchParamInput("q", 50);
  const loc = useLocation();
  const navigate = useNavigate();
  useEffect(() => { onLocation?.(loc.search); }, [loc.search, onLocation]);
  return (
    <div>
      <input aria-label="query" value={value} onChange={(e) => setValue(e.target.value)} />
      <output data-testid="url">{loc.search}</output>
      <output data-testid="debounced">{debounced}</output>
      <output data-testid="pending">{String(pending)}</output>
      <button onClick={() => navigate("/people?q=Asha&status=living")}>elsewhere</button>
      <button onClick={() => navigate(-1)}>back</button>
    </div>
  );
}

const renderAt = (route: string, onLocation?: (search: string) => void) =>
  render(
    <MemoryRouter initialEntries={[route]}>
      <Probe onLocation={onLocation} />
    </MemoryRouter>,
  );

/** The address is written in a transition, so it may follow the settled text by a moment. */
const query = () => new URLSearchParams(screen.getByTestId("url").textContent ?? "");

describe("useSearchParamInput", () => {
  it("starts from the URL query", () => {
    renderAt("/people?q=Ravi");
    expect(screen.getByLabelText("query")).toHaveValue("Ravi");
    expect(screen.getByTestId("debounced")).toHaveTextContent("Ravi");
  });

  it("keeps typed text locally, then writes the settled query to the URL without dropping other params", async () => {
    renderAt("/people?status=living");
    await userEvent.type(screen.getByLabelText("query"), "Manish Kumar");
    expect(screen.getByLabelText("query")).toHaveValue("Manish Kumar");
    expect(screen.getByTestId("pending")).toHaveTextContent("true");
    await screen.findByText("Manish Kumar", { selector: "[data-testid=debounced]" });
    expect(screen.getByTestId("pending")).toHaveTextContent("false");
    await waitFor(() => expect(query().get("q")).toBe("Manish Kumar"));
    expect(query().get("status")).toBe("living");
  });

  it("removes the param when the input is cleared", async () => {
    renderAt("/people?q=Ravi");
    await userEvent.clear(screen.getByLabelText("query"));
    await waitFor(() => expect(query().has("q")).toBe(false));
  });

  it("adopts a query that arrives from navigation (back/forward, links)", async () => {
    renderAt("/people?q=Ravi");
    await userEvent.click(screen.getByRole("button", { name: "elsewhere" }));
    expect(screen.getByLabelText("query")).toHaveValue("Asha");
    await screen.findByText("Asha", { selector: "[data-testid=debounced]" });
    expect(new URLSearchParams(screen.getByTestId("url").textContent ?? "").get("q")).toBe("Asha");
  });
  it("never replaces an externally navigated query with stale or pending input", async () => {
    const locations: string[] = [];
    renderAt("/people?q=Ravi", (search) => locations.push(search));
    fireEvent.change(screen.getByLabelText("query"), { target: { value: "Pending" } });
    // at once: with a wait in between, the 50 ms can end first on a slow machine and "Pending" is rightly written
    fireEvent.click(screen.getByText("elsewhere"));
    await waitFor(() => expect(query().get("q")).toBe("Asha"));
    await act(() => new Promise((r) => setTimeout(r, 120)));
    expect(locations.slice(1).map((s) => new URLSearchParams(s).get("q"))).toEqual(["Asha"]);
    await userEvent.click(screen.getByRole("button", { name: "back" }));
    await waitFor(() => expect(query().get("q")).toBe("Ravi"));
    await act(() => new Promise((r) => setTimeout(r, 120)));
    expect(screen.getByLabelText("query")).toHaveValue("Ravi");
    expect(new URLSearchParams(screen.getByTestId("url").textContent ?? "").get("q")).toBe("Ravi");
  });

});
