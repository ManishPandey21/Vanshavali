import { useState } from "react";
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
  fireEvent.click(within(confirmation).getByRole("button", { name: "Keep editing" }));
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Draft");
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.click(within(screen.getByRole("dialog", { name: "Discard unsaved changes?" })).getByRole("button", { name: "Discard" }));
  expect(close).toHaveBeenCalledOnce();
});

/** `mounted`: the editor is rendered only while open (as profile editors are), so closing deletes the whole subtree. */
function Editor({ mounted }: { mounted: boolean }) {
  const [open, setOpen] = useState(false);
  const dialog = (
    <Dialog open={open} protectChanges onClose={() => setOpen(false)} title="Edit birth">
      <label>Place<input /></label>
      <button onClick={() => setOpen(false)}>Cancel</button>
    </Dialog>
  );
  return (
    <>
      <button onClick={() => setOpen(true)}>Edit birth details</button>
      {mounted ? open && dialog : dialog}
    </>
  );
}

const closings = (["discard", "escape", "save"] as const).flatMap((how) => [
  [how, true],
  [how, false],
] as const);

it.each(closings)("unlocks page scrolling and returns focus after the dialog closes (%s, conditionally mounted: %s)", (how, mounted) => {
  document.body.style.overflow = "";
  renderWithProviders(<Editor mounted={mounted} />);
  const opener = screen.getByRole("button", { name: "Edit birth details" });
  opener.focus();
  fireEvent.click(opener);
  expect(document.body.style.overflow).toBe("hidden");
  if (how === "save") {
    fireEvent.click(screen.getByRole("button", { name: "Cancel" })); // unchanged form: closes at once
  } else {
    fireEvent.change(screen.getByRole("textbox", { name: "Place" }), { target: { value: "Test village" } });
    if (how === "escape") fireEvent.keyDown(document, { key: "Escape" });
    else fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    // the discard confirmation opens over the editor; confirming closes both in one render
    fireEvent.click(within(screen.getByRole("dialog", { name: "Discard unsaved changes?" })).getByRole("button", { name: "Discard" }));
  }
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(document.body.style.overflow).toBe("");
  expect(opener).toHaveFocus();
});

it("makes the page behind unreachable while any dialog is open", () => {
  const root = document.createElement("div");
  root.id = "root";
  document.body.append(root);
  const ui = (first: boolean, second: boolean) => (
    <>
      <Dialog open={first} onClose={() => {}} title="First">one</Dialog>
      <Dialog open={second} onClose={() => {}} title="Second">two</Dialog>
    </>
  );
  const { rerender } = renderWithProviders(ui(true, true));
  expect(root).toHaveAttribute("inert");
  rerender(ui(true, false));
  expect(root).toHaveAttribute("inert");
  rerender(ui(false, false));
  expect(root).not.toHaveAttribute("inert");
  root.remove();
});

it("starts at the dialog itself while its first control is still waiting, never on the page behind", () => {
  renderWithProviders(<Dialog open onClose={() => {}} title="Move and zoom the photo"><label>Zoom<input type="range" disabled data-autofocus /></label></Dialog>);
  expect(screen.getByRole("dialog", { name: "Move and zoom the photo" })).toHaveFocus();
});
