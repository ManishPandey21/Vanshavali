import { expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../test/utils";
import { PasswordInput } from "./PasswordInput";

it("shows and hides what was typed, and keeps it", async () => {
  renderWithProviders(<PasswordInput id="pw" aria-label="Password" />);
  const box = screen.getByLabelText("Password");
  await userEvent.type(box, "mango-tree-1931");
  expect(box).toHaveAttribute("type", "password");
  await userEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(box).toHaveAttribute("type", "text");
  await userEvent.click(screen.getByRole("button", { name: "Hide password" }));
  expect(box).toHaveAttribute("type", "password");
  expect(box).toHaveValue("mango-tree-1931");
});
