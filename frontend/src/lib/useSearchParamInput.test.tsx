import { describe, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { useSearchParamInput } from "./useSearchParamInput";

function Probe() {
  const { value, setValue, debounced, pending } = useSearchParamInput("q", 50);
  const loc = useLocation();
  const navigate = useNavigate();
  return (
    <div>
      <input aria-label="query" value={value} onChange={(e) => setValue(e.target.value)} />
      <output data-testid="url">{loc.search}</output>
      <output data-testid="debounced">{debounced}</output>
      <output data-testid="pending">{String(pending)}</output>
      <button onClick={() => navigate("/people?q=Asha&status=living")}>elsewhere</button>
    </div>
  );
}

const renderAt = (route: string) =>
  render(
    <MemoryRouter initialEntries={[route]}>
      <Probe />
    </MemoryRouter>,
  );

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
    const url = new URLSearchParams(screen.getByTestId("url").textContent ?? "");
    expect(url.get("q")).toBe("Manish Kumar");
    expect(url.get("status")).toBe("living");
  });

  it("removes the param when the input is cleared", async () => {
    renderAt("/people?q=Ravi");
    await userEvent.clear(screen.getByLabelText("query"));
    await act(() => new Promise((r) => setTimeout(r, 120)));
    expect(new URLSearchParams(screen.getByTestId("url").textContent ?? "").has("q")).toBe(false);
  });

  it("adopts a query that arrives from navigation (back/forward, links)", async () => {
    renderAt("/people?q=Ravi");
    await userEvent.click(screen.getByRole("button", { name: "elsewhere" }));
    expect(screen.getByLabelText("query")).toHaveValue("Asha");
    await screen.findByText("Asha", { selector: "[data-testid=debounced]" });
    expect(new URLSearchParams(screen.getByTestId("url").textContent ?? "").get("q")).toBe("Asha");
  });
});
