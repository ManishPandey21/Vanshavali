import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { jsonResponse, makeTree, renderWithProviders } from "../../test/utils";
import { AlbumScanner } from "./AlbumScanner";
import { TaggedPhoto } from "./TaggedPhoto";
import { VoiceMemories } from "./VoiceMemories";
import { clock, extensionFor } from "./useRecorder";

const doc = (over: Record<string, unknown> = {}) => ({
  id: "d1",
  category: "audio",
  title: "Lahore days",
  mime_type: "audio/webm",
  privacy_level: "TREE_MEMBERS",
  scan_status: "clean",
  ocr_status: "not_requested",
  extraction_status: "not_requested",
  preview_status: "completed",
  created_by: "u1",
  created_at: "2026-12-01T10:00:00Z",
  variants: ["original", "stream"],
  can_edit_details: true,
  can_edit_sharing: true,
  transcript: null,
  links: [],
  ...over,
});

type Handler = (url: string, init?: RequestInit) => unknown;
function serve(handler: Handler) {
  const calls: { url: string; method: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET", body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body });
      const answer = handler(url, init);
      if (answer instanceof Response) return Promise.resolve(answer);
      if (answer !== undefined) return Promise.resolve(jsonResponse(answer));
      if (url.includes("/members")) return Promise.resolve(jsonResponse([{ id: "m1", user_id: "u1", display_name: "Asha Verma" }]));
      if (url.includes("/auth/me")) return Promise.resolve(jsonResponse({ id: "u1" }));
      if (url.includes("/branches")) return Promise.resolve(jsonResponse([]));
      return Promise.resolve(jsonResponse({ items: [], next_cursor: null }));
    }),
  );
  return calls;
}

let track: { stop: ReturnType<typeof vi.fn> };
class FakeRecorder {
  static isTypeSupported = (m: string) => m === "audio/mp4"; // an iPhone
  state = "inactive";
  mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(_: unknown, o: { mimeType?: string }) {
    this.mimeType = o.mimeType ?? "";
  }
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["sound"], { type: this.mimeType }) });
    this.onstop?.();
  }
}
function microphone(getUserMedia: () => Promise<unknown>) {
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
}

beforeEach(() => {
  track = { stop: vi.fn() };
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: undefined });
});

describe("VoiceMemories", () => {
  it("records, switches the microphone off, and saves as a recording about this person", async () => {
    const calls = serve((url, init) => (url.endsWith("/documents") && init?.method === "POST" ? doc() : undefined));
    microphone(() => Promise.resolve({ getTracks: () => [track] }));
    renderWithProviders(<VoiceMemories personId="p1" canAdd />);
    expect(screen.getByText(/please ask them/i)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Record a story" }));
    const stop = await screen.findByRole("button", { name: "Stop" });
    expect(stop).toHaveFocus();
    await userEvent.click(stop);
    expect(track.stop).toHaveBeenCalled();
    expect(await screen.findByText("It is not saved yet.")).toBeVisible();
    expect(calls.some((c) => c.method === "POST")).toBe(false); // nothing sent before Save
    const name = screen.getByRole("textbox", { name: /Name of this recording/ });
    await userEvent.clear(name);
    await userEvent.type(name, "Lahore days");
    expect(screen.getByRole("radio", { name: "Only me" })).toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Save recording" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    const form = calls.find((c) => c.method === "POST")!.body as FormData;
    expect(Object.fromEntries(["category", "title", "link_target_type", "link_target_id", "privacy_level"].map((k) => [k, form.get(k)]))).toEqual({
      category: "audio",
      title: "Lahore days",
      link_target_type: "person",
      link_target_id: "p1",
      privacy_level: "ONLY_ME",
    });
    expect((form.get("file") as File).name).toMatch(/^voice-memory-.*\.m4a$/);
    expect((await screen.findAllByText("“Lahore days” is saved."))[0]).toBeInTheDocument();
  });

  it("asks before throwing a recording away", async () => {
    serve(() => undefined);
    microphone(() => Promise.resolve({ getTracks: () => [track] }));
    renderWithProviders(<VoiceMemories personId="p1" canAdd />);
    await userEvent.click(screen.getByRole("button", { name: "Record a story" }));
    await userEvent.click(await screen.findByRole("button", { name: "Stop" }));
    await userEvent.click(await screen.findByRole("button", { name: "Throw away" }));
    const dialog = screen.getByRole("dialog", { name: "Throw away this recording?" });
    expect(dialog).toBeVisible();
    await userEvent.click(within(dialog).getByRole("button", { name: "Throw away" }));
    expect(await screen.findByRole("button", { name: "Record a story" })).toBeVisible();
  });

  it.each([
    ["NotAllowedError", /microphone is blocked/i],
    ["NotFoundError", /No microphone was found/i],
    ["NotReadableError", /Another app may be using/i],
  ])("explains %s in plain words and still offers a file", async (name, words) => {
    serve(() => undefined);
    microphone(() => Promise.reject(new DOMException("x", name)));
    renderWithProviders(<VoiceMemories personId="p1" canAdd />);
    await userEvent.click(screen.getByRole("button", { name: "Record a story" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(words);
    expect(screen.getByRole("button", { name: "Add a recording" })).toBeEnabled();
  });

  it("offers only a file where the browser cannot record, and refuses a picture", async () => {
    serve(() => undefined);
    renderWithProviders(<VoiceMemories personId="p1" canAdd />);
    expect(screen.queryByRole("button", { name: "Record a story" })).toBeNull();
    expect(screen.getByText(/cannot record sound/)).toBeVisible();
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    fireEvent.change(input, { target: { files: [new File(["x"], "a.png", { type: "image/png" })] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("That is not a sound recording");
    fireEvent.change(input, { target: { files: [new File(["x"], "nani.m4a", { type: "audio/mp4" })] } });
    expect(await screen.findByDisplayValue("nani")).toBeVisible();
  });

  it("lets a viewer listen and read, but not record or write", async () => {
    serve((url) => (url.includes("/documents?") ? { items: [doc({ transcript: "We came by train.", can_edit_details: false, can_edit_sharing: false })], next_cursor: null } : undefined));
    renderWithProviders(<VoiceMemories personId="p1" canAdd={false} />);
    expect(await screen.findByText("We came by train.")).toBeVisible();
    expect(await screen.findByText(/Saved by Asha Verma on/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Listen to Lahore days" })).toBeVisible();
    for (const n of ["Record a story", "Add a recording", "Change the words", "Write down what is said"]) expect(screen.queryByRole("button", { name: n })).toBeNull();
  });

  it("saves the words of a recording", async () => {
    const calls = serve((url, init) => (init?.method === "PATCH" ? doc({ transcript: "नमस्ते" }) : url.includes("/documents?") ? { items: [doc()], next_cursor: null } : undefined));
    renderWithProviders(<VoiceMemories personId="p1" canAdd />);
    await userEvent.click(await screen.findByRole("button", { name: "Write down what is said" }));
    fireEvent.change(screen.getByRole("textbox", { name: "What is said" }), { target: { value: " नमस्ते " } });
    await userEvent.click(screen.getByRole("button", { name: "Save the words" }));
    await waitFor(() => expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ transcript: "नमस्ते" }));
  });
});

describe("TaggedPhoto", () => {
  const people = [
    { link_id: "l1", person_id: "p1", display_name: "Kamla Devi", position: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 } },
    { link_id: "l2", person_id: "p2", display_name: "Ram Lal", position: null },
  ];
  const photo = (over = {}) =>
    serve((url, init) => {
      if (init?.method === "PUT") return { ...people[1], position: { x: 0.5, y: 0.5 } };
      if (url.endsWith("/documents/d1")) return doc({ category: "photo", mime_type: "image/jpeg", variants: ["preview"], ...over });
      if (url.endsWith("/people")) return people;
      if (url.includes("/download-url")) return { url: "/api/v1/files/tok", expires_at: "", variant: "preview" };
      if (url.endsWith("/files/tok")) return new Response("img");
      return undefined;
    });

  it("marks a face with the sliders alone", async () => {
    const calls = photo();
    renderWithProviders(<TaggedPhoto treeId="tree-1" documentId="d1" alt="Wedding" />);
    await userEvent.click(await screen.findByRole("button", { name: "Show where Ram Lal is" }));
    fireEvent.change(screen.getByRole("slider", { name: "Size of the box" }), { target: { value: "0" } });
    fireEvent.change(screen.getByRole("slider", { name: "Left to right" }), { target: { value: "80" } });
    fireEvent.change(screen.getByRole("slider", { name: "Top to bottom" }), { target: { value: "30" } });
    await userEvent.click(screen.getByRole("button", { name: "Save: this is Ram Lal" }));
    await waitFor(() => expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ position: { x: 0.8, y: 0.3 } }));
    expect(calls.find((c) => c.method === "PUT")?.url).toContain("/documents/d1/links/l2/position");
  });

  it("notices the first face the family names, once and quietly", async () => {
    window.localStorage.clear();
    const nobodyYet = [{ ...people[1] }];
    serve((url, init) => {
      if (init?.method === "PUT") return { ...people[1], position: { x: 0.5, y: 0.5 } };
      if (url.endsWith("/documents/d1")) return doc({ category: "photo", mime_type: "image/jpeg", variants: ["preview"] });
      if (url.endsWith("/people")) return nobodyYet;
      if (url.includes("/download-url")) return { url: "/api/v1/files/tok", expires_at: "", variant: "preview" };
      if (url.endsWith("/files/tok")) return new Response("img");
      return undefined;
    });
    const words = "Now everyone in the family will know that this is Ram Lal.";
    renderWithProviders(<TaggedPhoto treeId="tree-1" documentId="d1" alt="Wedding" />);
    const mark = async () => {
      await userEvent.click(await screen.findByRole("button", { name: "Show where Ram Lal is" }));
      expect(screen.queryByText(words)).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Save: this is Ram Lal" }));
    };
    await mark();
    expect(await screen.findByText(words)).toBeVisible();
    await mark(); // a second time says only that it is saved
    expect(await screen.findByText("Ram Lal is marked on the photo.")).toBeInTheDocument();
    expect(screen.queryByText(words)).toBeNull();
  });

  it("shows names to a viewer without any way to change them, and can hide them", async () => {
    photo({ can_edit_details: false });
    renderWithProviders(<TaggedPhoto treeId="tree-1" documentId="d1" alt="Wedding" />);
    const area = await screen.findByTestId("tagged-photo");
    expect(within(area).getByText("Kamla Devi")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Show where|Move|Remove|Not in|Name someone/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Hide names" }));
    expect(within(area).queryByText("Kamla Devi")).toBeNull();
  });
});

describe("AlbumScanner", () => {
  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
    HTMLCanvasElement.prototype.toBlob = function (cb) {
      cb(new Blob(["jpeg"], { type: "image/jpeg" }));
    };
  });

  it("saves each print on its own with everyone in it, and retries only what failed", async () => {
    let n = 0;
    const calls = serve((url, init) => {
      if (url.endsWith("/trees/tree-1")) return makeTree();
      if (url.endsWith("/people/p1")) return { id: "p1", display_name: "Kamla Devi" };
      if (url.endsWith("/documents") && init?.method === "POST") {
        n += 1;
        return n === 2 ? jsonResponse({ error: { code: "privacy_too_open", message: "x" } }, 422) : doc({ id: `d${n}`, title: `Print ${n}`, preview_status: "skipped", variants: [] });
      }
      return undefined;
    });
    const done = vi.fn();
    renderWithProviders(<AlbumScanner treeId="tree-1" defaultPersonIds={["p1"]} onDone={done} />, { tree: null });
    await screen.findByRole("heading", { name: "Scan an album page" });
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/people/p1"))).toBe(true));
    await userEvent.upload(screen.getByLabelText("Choose a photo", { selector: "input" }), new File(["x"], "page.jpg", { type: "image/jpeg" }));
    fireEvent.load(await screen.findByAltText("The album page you photographed"));
    await userEvent.click(screen.getByRole("button", { name: "Add a box" }));
    await userEvent.click(screen.getByRole("button", { name: "Use the whole photo" }));
    // the box moves with the arrow keys, and the numbers follow
    const box = screen.getByRole("button", { name: "Box around picture 1" });
    fireEvent.keyDown(box, { key: "ArrowRight" });
    expect(screen.getAllByRole("spinbutton", { name: "Left edge", hidden: true })[0]).toHaveValue(26);
    await userEvent.type(screen.getAllByRole("textbox", { name: "About which year? (if you know)" })[0], "65");
    await userEvent.click(screen.getByRole("button", { name: "Save 2 photos" }));
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0); // "65" is not a year
    const year = screen.getAllByRole("textbox", { name: "About which year? (if you know)" })[0];
    expect(year).toBeInvalid();
    fireEvent.change(year, { target: { value: "1965" } });
    await userEvent.click(screen.getByRole("button", { name: "Save 2 photos" }));
    expect(await screen.findByText(/Someone here is kept more private/)).toBeVisible();
    const first = calls.filter((c) => c.method === "POST")[0].body as FormData;
    expect(first.getAll("person_ids")).toEqual(["p1"]);
    expect(JSON.parse(String(first.get("document_date")))).toEqual({ precision: "circa", year: 1965 });
    await userEvent.click(screen.getByRole("button", { name: "Save 1 photo" }));
    await userEvent.click(await screen.findByRole("button", { name: "Finish" }));
    expect(done.mock.calls[0][0]).toHaveLength(2);
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(3);
  });
});

it("writes times and file names people recognise", () => {
  expect([clock(5), clock(65), clock(3661)]).toEqual(["00:05", "01:05", "1:01:01"]);
  expect([extensionFor("audio/mp4"), extensionFor("audio/webm;codecs=opus"), extensionFor("audio/ogg")]).toEqual(["m4a", "webm", "ogg"]);
});
