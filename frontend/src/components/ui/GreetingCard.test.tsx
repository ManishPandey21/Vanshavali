import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { attested, jsonResponse, renderWithProviders } from "../../test/utils";
import { GreetingCardButton } from "./GreetingCard";

const drawn = vi.hoisted(() => vi.fn());
vi.mock("../../lib/cards", () => ({ drawCard: drawn }));

describe("greeting card", () => {
  it("is drawn with the sender's own words, shown first, and offered as a file", async () => {
    vi.stubGlobal("fetch", vi.fn(attested(async () => jsonResponse({ id: "u1", display_name: "Asha", email: null }))));
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:card", revokeObjectURL: () => undefined }));
    drawn.mockResolvedValue(new Blob(["png"], { type: "image/png" }));
    renderWithProviders(<GreetingCardButton kind="birthday" names="Meenakshi" />);
    await userEvent.click(screen.getByRole("button", { name: /Make a card/ }));
    const line = screen.getByRole("textbox");
    await userEvent.clear(line);
    await userEvent.type(line, "With love from all of us");
    await userEvent.click(screen.getByRole("button", { name: "Make a card" }));
    expect(await screen.findByRole("img", { name: /Meenakshi\. With love from all of us/ })).toBeInTheDocument();
    expect(drawn.mock.calls[0]![0]).toMatchObject({ kind: "greeting", tone: "joy", name: "Meenakshi", line: "With love from all of us" });
    expect(screen.getByRole("link", { name: /Save/ })).toHaveAttribute("download", "vanshavali-birthday.png");
  });
});
