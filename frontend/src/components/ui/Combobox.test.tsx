import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../test/utils";
import { Combobox } from "./Combobox";

const options = [{ key: "hi", value: "hi", label: "Hindi", textValue: "Hindi" }];

describe("Combobox", () => {
  afterEach(() => vi.useRealTimers());

  it("closes the list a moment after it loses focus, and stays open when focus returns", () => {
    vi.useFakeTimers();
    renderWithProviders(<Combobox label="Language" text="" onTextChange={() => undefined} options={options} onSelect={() => undefined} />);
    const input = screen.getByRole("combobox", { name: "Language" });
    fireEvent.focus(input);
    expect(input).toHaveAttribute("aria-expanded", "true");
    fireEvent.blur(input);
    fireEvent.focus(input); // back before the list closed
    act(() => vi.advanceTimersByTime(200));
    expect(input).toHaveAttribute("aria-expanded", "true");
    fireEvent.blur(input);
    act(() => vi.advanceTimersByTime(200));
    expect(input).toHaveAttribute("aria-expanded", "false");
  });

  it("does not update after it is removed (a late close once threw 'window is not defined' in CI)", () => {
    vi.useFakeTimers();
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { unmount } = renderWithProviders(<Combobox label="Language" text="" onTextChange={() => undefined} options={options} onSelect={() => undefined} />);
    const input = screen.getByRole("combobox", { name: "Language" });
    fireEvent.focus(input);
    fireEvent.blur(input);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(200);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});
