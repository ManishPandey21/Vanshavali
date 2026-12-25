import { afterEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, useNavigate } from "react-router-dom";
import { ScrollToTop } from "./App";

afterEach(() => vi.restoreAllMocks());

function Back() {
  const go = useNavigate();
  return <button onClick={() => go(-1)}>back</button>;
}

it("opens a new page at its top, and leaves going back, filters and in-page links alone", async () => {
  const scroll = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  render(
    <MemoryRouter initialEntries={["/start"]}>
      <ScrollToTop />
      <Link to="/t/1">tree</Link>
      <Link to="/t/1?view=list">list</Link>
      <Link to="/t/2#news">news</Link>
      <Back />
    </MemoryRouter>,
  );
  expect(scroll).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("link", { name: "tree" }));
  expect(scroll).toHaveBeenCalledExactlyOnceWith(0, 0);
  await userEvent.click(screen.getByRole("link", { name: "list" }));
  await userEvent.click(screen.getByRole("link", { name: "news" }));
  await userEvent.click(screen.getByRole("button", { name: "back" }));
  expect(scroll).toHaveBeenCalledTimes(1);
});
