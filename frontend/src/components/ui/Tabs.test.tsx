import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Tabs } from "./Tabs";

it("cycles backwards through visible primary tabs and exposes secondary sections", () => {
  function Example() {
    const [active, setActive] = useState("overview");
    return <Tabs tabs={["overview", "family", "events", "photos", "heritage", "history"].map((id) => ({ id, label: id }))} primaryIds={["overview", "family", "events", "photos"]} active={active} onChange={setActive} label="More sections"><p>{active}</p></Tabs>;
  }
  render(<Example />);
  fireEvent.keyDown(screen.getByRole("tab", { name: "overview" }), { key: "ArrowLeft" });
  expect(screen.getByRole("tab", { name: "photos" })).toHaveAttribute("aria-selected", "true");
  fireEvent.change(screen.getByRole("combobox", { name: "More sections" }), { target: { value: "history" } });
  expect(screen.getByRole("tab", { name: "history" })).toHaveAttribute("aria-selected", "true");
});

it("names the menu's purpose and groups the extra sections by meaning", async () => {
  const onChange = vi.fn();
  render(
    <Tabs
      label="More sections"
      primaryIds={["overview"]}
      morePlaceholder="Choose a section (3 more)"
      tabs={[
        { id: "overview", label: "Overview" },
        { id: "documents", label: "Documents", group: "Records and evidence" },
        { id: "sources", label: "Sources", group: "Records and evidence" },
        { id: "privacy", label: "Privacy", group: "Privacy and change history" },
      ]}
      active="overview"
      onChange={onChange}
    >
      <p>panel</p>
    </Tabs>,
  );
  const menu = screen.getByRole("combobox", { name: /More sections/ });
  expect(within(menu).getByRole("option", { name: "Choose a section (3 more)" })).toBeDisabled();
  const records = within(menu).getByRole("group", { name: "Records and evidence" });
  expect(within(records).getAllByRole("option").map((o) => o.textContent)).toEqual(["Documents", "Sources"]);
  expect(within(menu).getByRole("group", { name: "Privacy and change history" })).toBeInTheDocument();
  await userEvent.selectOptions(menu, "sources");
  expect(onChange).toHaveBeenCalledWith("sources");
});
