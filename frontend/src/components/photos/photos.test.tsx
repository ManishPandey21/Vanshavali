import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18n from "../../i18n";
import { jsonResponse, renderWithProviders } from "../../test/utils";
import { AddPhotosDialog } from "./AddPhotosDialog";
import { PhotoGallery } from "./PhotoGallery";

beforeEach(async () => {
  await i18n.changeLanguage("en");
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:${++n}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

it("starts at the photo chooser and shows what was picked", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(jsonResponse([]))));
  renderWithProviders(<AddPhotosDialog onClose={() => undefined} />);
  const input = screen.getByLabelText(/Choose photos/, { selector: "input" });
  expect(input).toHaveFocus(); // not the caption, which would open the keyboard first
  await userEvent.upload(input, ["a", "b"].map((x) => new File([x], `${x}.jpg`, { type: "image/jpeg" })));
  expect(screen.getByTestId("chosen-photos").querySelectorAll("img")).toHaveLength(2);
  expect(screen.getByText("2 photos chosen")).toBeInTheDocument();
  await userEvent.upload(input, Array.from({ length: 9 }, (_, i) => new File([String(i)], `${i}.jpg`, { type: "image/jpeg" })));
  expect(screen.getByTestId("chosen-photos").querySelectorAll("img")).toHaveLength(6);
  expect(screen.getByText("+3 more")).toBeInTheDocument();
});

const gallery = (editable: boolean) => {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: RequestInfo | URL) => {
      const u = String(url);
      if (u.endsWith("/documents/d1")) return Promise.resolve(jsonResponse({ id: "d1", variants: ["preview"], preview_status: "completed", can_edit_details: editable }));
      if (u.endsWith("/people")) return Promise.resolve(jsonResponse(editable ? [] : [{ link_id: "l1", person_id: "p1", display_name: "Kamla Devi", position: null }]));
      if (u.includes("/download-url")) return Promise.resolve(jsonResponse({ url: "/api/v1/files/tok", expires_at: "", variant: "preview" }));
      if (u.endsWith("/files/tok")) return Promise.resolve(new Response("img"));
      return Promise.resolve(jsonResponse({ urls: {} }));
    }),
  );
  renderWithProviders(<PhotoGallery label="Photos" photos={[{ id: "d1", caption: "" }]} />);
};

it("asks who is in an opened photo", async () => {
  gallery(true);
  await userEvent.click(screen.getByRole("button", { name: "Open Photo 1" }));
  expect(await screen.findByRole("heading", { name: "Who is in this photo?" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Name someone in this photo" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Next photo" })).not.toBeInTheDocument(); // there is only one
});

it("shows a viewer who is named, with nothing to change", async () => {
  gallery(false);
  await userEvent.click(screen.getByRole("button", { name: "Open Photo 1" }));
  expect(await screen.findByText("Kamla Devi")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Name someone|Show where|Not in/ })).not.toBeInTheDocument();
});
