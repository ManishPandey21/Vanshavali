import { fireEvent, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/utils";
import { Dialog } from "./Dialog";

it("protects changed fields on Cancel and preserves the form until discard is confirmed", () => {
  const close = vi.fn();
  renderWithProviders(<Dialog open protectChanges onClose={close} title="Edit details"><label>Name<input /></label><button onClick={close}>Cancel</button></Dialog>);
  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Draft" } });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(close).not.toHaveBeenCalled();
  const confirmation = screen.getByRole("dialog", { name: "Discard unsaved changes?" });
  fireEvent.click(within(confirmation).getByRole("button", { name: "Cancel" }));
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Draft");
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.click(within(screen.getByRole("dialog", { name: "Discard unsaved changes?" })).getByRole("button", { name: "Discard changes" }));
  expect(close).toHaveBeenCalledOnce();
});
