import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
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
