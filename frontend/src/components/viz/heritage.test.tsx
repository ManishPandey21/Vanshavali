import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AncestryOut, EventOut, RenderJobOut, StoryOut } from "../../api/types";
import { jsonResponse, makeTree, renderWithProviders } from "../../test/utils";
import { EventDialog } from "../../pages/tree/person/EventDialog";
import { ReminderDialog } from "../events/ReminderControl";
import { StoryTimeline } from "./StoryTimeline";
import { AncestryChart, DEFAULT_ANCESTRY } from "./AncestryChart";
import { AnimatedExport } from "./AnimatedExport";
import { abbreviateSurname } from "../../lib/fanLabel";

type Handler = (url: string, init?: RequestInit) => unknown;

function mockFetch(handler: Handler) {
  const fn = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    const out = handler(String(url), init);
    return Promise.resolve(out instanceof Response ? out : jsonResponse(out ?? {}));
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

function bodyOf(fn: ReturnType<typeof mockFetch>, match: (url: string, init?: RequestInit) => boolean) {
  const call = fn.mock.calls.find(([u, i]) => match(String(u), i as RequestInit | undefined));
  return call ? JSON.parse(String((call[1] as RequestInit).body)) : undefined;
}

afterEach(() => vi.unstubAllGlobals());

const event: EventOut = {
  id: "e1",
  type: "religious_ceremony",
  category: "mundan",
  title: "Raju's mundan",
  significance: "milestone",
  subtype: null,
  date: { precision: "exact", year: 1993, month: 3, day: 4 },
  time: null,
  timezone_id: null,
  utc_offset_minutes: null,
  place_id: null,
  place_as_recorded: "Vindhyachal",
  origin_place_id: null,
  origin_place_as_recorded: null,
  latitude: 25.17,
  longitude: 82.51,
  location_precision: "locality",
  reason: null,
  description: null,
  is_preferred: true,
  evidence_status: "USER_ASSERTION",
  confidence: "unknown",
  participants: [{ person_id: "p1", role: "principal", display_name: "Raju Iyer" }],
  media_count: 0,
};

describe("life event form", () => {
  it("creates a categorised, geotagged event with the derived type", async () => {
    const fetch = mockFetch((_url, init) => (init?.method === "POST" ? { ...event, id: "new" } : { items: [] }));
    const onClose = vi.fn();
    renderWithProviders(<EventDialog personId="p1" event={null} onClose={onClose} />);
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText("What happened?"), "upanayana");
    expect(screen.getByLabelText("Event type")).toHaveValue("religious_ceremony");
    expect(screen.getByLabelText("Event type")).toBeDisabled();
    await user.type(screen.getByLabelText("Title"), "Thread ceremony at Kashi");
    await user.click(screen.getByText("Exact location (optional)"));
    await user.type(screen.getByLabelText("Latitude"), "25.31");
    await user.click(screen.getByRole("button", { name: "Save" }));
    // a lone latitude is refused before anything is sent
    expect(await screen.findByText("Enter both latitude and longitude, or neither.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Longitude"), "83.01");
    await user.selectOptions(screen.getByLabelText("How significant?"), "milestone");
    await user.selectOptions(screen.getByLabelText("Who can see this event?"), "PRIVATE_TREE_ADMINS");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const body = bodyOf(fetch, (u, i) => u.includes("/events") && i?.method === "POST");
    expect(body).toMatchObject({
      type: "religious_ceremony",
      category: "upanayana",
      title: "Thread ceremony at Kashi",
      significance: "milestone",
      privacy_level: "PRIVATE_TREE_ADMINS",
      latitude: 25.31,
      longitude: 83.01,
      location_precision: "approximate",
    });
  });
});

describe("reminder settings", () => {
  it("saves lead times, custom days, yearly repeat and only available channels", async () => {
    const fetch = mockFetch((url, init) => {
      if (url.includes("/notification-channels")) return { email: true, sms: false, whatsapp: true };
      if (url.includes("/notification-contacts")) return [{ id: "c1", channel: "whatsapp", address_hint: "…10", verified: true }];
      if (init?.method === "POST") return { id: "r1" };
      return [];
    });
    const onClose = vi.fn();
    renderWithProviders(<ReminderDialog treeId="tree-1" event={{ ...event, type: "birth", category: "birth", title: null }} existing={null} onClose={onClose} />);
    const user = userEvent.setup();
    await screen.findByRole("checkbox", { name: "WhatsApp" });
    expect(screen.queryByText(/SMS \(|not available/)).not.toBeInTheDocument(); // not mentioned at all (ADR-0046 §4)
    expect(screen.queryByRole("checkbox", { name: /SMS/ })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Every year/ })).toBeChecked(); // birthdays repeat
    await user.click(screen.getByRole("checkbox", { name: "A week before" }));
    await user.type(screen.getByLabelText(/Other days before/), "30, 400");
    expect(screen.getByText(/whole days from 0 to 365/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.clear(screen.getByLabelText(/Other days before/));
    await user.type(screen.getByLabelText(/Other days before/), "30");
    await user.click(screen.getByRole("checkbox", { name: "WhatsApp" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(bodyOf(fetch, (u, i) => u.endsWith("/reminders") && i?.method === "POST")).toEqual({
      event_id: "e1",
      lead_days: [0, 7, 30],
      channels: ["email", "whatsapp"],
      note: null,
      recurrence: "annual",
    });
  });
});

const story: StoryOut = {
  person: { id: "p1", display_name: "Mohan Iyer", profile_status: "deceased", event_count: 3 },
  summary: "Mohan Iyer: 3 life events, from 1955 to 2015.",
  events: [
    { id: "a", type: "birth", label: "Birth", year: 1955, date_display: "2 Jan 1955", sort_key: "1955-01-02", significance: "standard", relatives: [], photos: [], place: { name: "Bhadohi", state: "Uttar Pradesh" } },
    { id: "b", type: "marriage", category: "marriage", label: "Wedding at Bhadohi", year: 1985, date_display: "10 Feb 1985", sort_key: "1985-02-10", significance: "milestone", description: "A three-day wedding.", relatives: [{ person_id: "p2", display_name: "Sita Iyer", role: "spouse" }], photos: [] },
    { id: "c", type: "death", label: "Death", year: 2015, date_display: "4 Mar 2015", sort_key: "2015-03-04", significance: "standard", relatives: [], photos: [] },
  ],
};

describe("lifetime event timeline", () => {
  it("groups by decade, shows details and steps through a slideshow", async () => {
    mockFetch((url) => (url.includes("/story") ? story : url.includes("render-jobs") ? [] : {}));
    renderWithProviders(<StoryTimeline personId="p1" showExport={false} />);
    const user = userEvent.setup();
    expect(await screen.findByText("The life of Mohan Iyer")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "1950s" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "1980s" })).toHaveTextContent("Wedding at Bhadohi");
    expect(screen.queryByText("A three-day wedding.")).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Detailed" }));
    expect(screen.getByText("A three-day wedding.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sita Iyer" })).toHaveAttribute("href", "/t/tree-1/people/p2");
    await user.click(screen.getByRole("radio", { name: "Slideshow" }));
    expect(screen.getByText("1 of 3")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: "Wedding at Bhadohi" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeEnabled();
  });
});

const ancestry: AncestryOut = {
  root_id: "p1",
  generations: 2,
  summary: "Ancestors of Raju Iyer over 2 generations: 2 known, 1 private, 2 not yet recorded.",
  missing_slots: [4, 5],
  nodes: [
    { slot: 1, generation: 0, side: "self", hidden: false, person: { id: "p1", display_name: "Raju Iyer", profile_status: "living", birth_display: "1990", birth_place: { name: "Varanasi" } } },
    { slot: 2, generation: 1, side: "paternal", hidden: false, person: { id: "p2", display_name: "Mohan Iyer", profile_status: "deceased", birth_display: "1955", death_display: "2015", birth_place: { name: "Bhadohi" }, village: "Bhadohi" } },
    { slot: 3, generation: 1, side: "maternal", hidden: true, person: null },
  ],
};

describe("fan and pedigree charts", () => {
  it("colours by the chosen attribute, lists gaps, and opens an accessible detail panel", async () => {
    mockFetch((url) => (url.includes("/viz/ancestry") ? ancestry : url.includes("/branches") ? [] : url.includes("render-jobs") ? [] : {}));
    function Harness() {
      const [settings, setSettings] = useState(DEFAULT_ANCESTRY);
      return <AncestryChart kind="fan" rootId="p1" settings={settings} onSettings={setSettings} />;
    }
    renderWithProviders(<Harness />);
    const user = userEvent.setup();
    expect((await screen.findAllByText(ancestry.summary!)).length).toBeGreaterThan(0);
    const legend = screen.getByRole("list", { name: "Legend" });
    expect(within(legend).getByText(/Paternal side/)).toBeInTheDocument();
    expect(within(legend).getByText("Private")).toBeInTheDocument();
    expect(within(legend).getByText("Not recorded")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Colour by"), "birthplace");
    expect(within(screen.getByRole("list", { name: "Legend" })).getByText(/Bhadohi/)).toBeInTheDocument();
    // keyboard: focus a person and open the detail panel
    const mohan = screen.getByRole("button", { name: /Mohan Iyer, 1955–2015, Paternal side/ });
    mohan.focus();
    await user.keyboard("{Enter}");
    const panel = await screen.findByRole("complementary");
    expect(within(panel).getByRole("heading", { name: "Mohan Iyer" })).toHaveFocus();
    expect(within(panel).getAllByText("Bhadohi", { selector: "dd" })).toHaveLength(2); // birthplace and village
    // the private parent has no name anywhere and is not a button
    expect(screen.queryByRole("button", { name: /Private/ })).not.toBeInTheDocument();
    // text alternative
    await user.click(screen.getByText("Show as a table / list"));
    expect(screen.getAllByRole("row").length).toBeGreaterThanOrEqual(6);
  });
});

describe("one colour source for a chart and its legend (B12)", () => {
  const hex = (css: string) => `#${(css.match(/\d+/g) ?? []).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
  const swatch = (label: RegExp) => {
    const item = within(screen.getByRole("list", { name: "Legend" })).getByText(label).closest("li")!;
    return hex(item.querySelector("span")!.style.background);
  };

  it.each(["fan", "pedigree"] as const)("draws every person in the %s in their legend colour, the root included", async (kind) => {
    mockFetch((url) => (url.includes("/viz/ancestry") ? ancestry : url.includes("/branches") || url.includes("render-jobs") ? [] : {}));
    function Harness() {
      const [settings, setSettings] = useState(DEFAULT_ANCESTRY);
      return <AncestryChart kind={kind} rootId="p1" settings={settings} onSettings={setSettings} />;
    }
    const { container } = renderWithProviders(<Harness />);
    await screen.findByRole("button", { name: /^Mohan Iyer/ });
    // a fan sector is filled; a pedigree box has a coloured side bar
    const drawn = (slot: number) => container.querySelector(kind === "fan" ? `[data-slot="${slot}"] path` : `[data-slot="${slot}"] rect + rect`)?.getAttribute("fill");
    expect(drawn(1)).toBe(swatch(/Root person|Centre|Self/i));
    expect(drawn(2)).toBe(swatch(/Paternal side/));
    expect(drawn(1)).not.toBe(drawn(2));
    // in any other colour mode the root follows the legend too
    await userEvent.setup().selectOptions(screen.getByLabelText("Colour by"), "birthplace");
    expect(drawn(1)).toBe(swatch(/Varanasi/));
    expect(drawn(2)).toBe(swatch(/Bhadohi/));
  });
});

describe("re-centring and filling gaps from the fan (ADR-0040)", () => {
  const serve = () => mockFetch((url) => (url.includes("/viz/ancestry") ? ancestry : url.includes("/branches") ? [] : url.includes("render-jobs") ? [] : url.includes("smart-add") ? [] : {}));

  it("centres on a selected person from the panel, by double-click and with the C key", async () => {
    serve();
    const onRecentre = vi.fn();
    renderWithProviders(<AncestryChart kind="fan" rootId="p1" settings={DEFAULT_ANCESTRY} onSettings={() => undefined} onRecentre={onRecentre} />);
    const user = userEvent.setup();
    const mohan = await screen.findByRole("button", { name: /Mohan Iyer, 1955–2015/ });
    await user.click(mohan);
    const panel = await screen.findByRole("complementary");
    await user.click(within(panel).getByRole("button", { name: "Centre the fan on Mohan Iyer" }));
    expect(onRecentre).toHaveBeenLastCalledWith(expect.objectContaining({ id: "p2" }));
    await user.dblClick(mohan);
    expect(onRecentre).toHaveBeenCalledTimes(2);
    mohan.focus();
    await user.keyboard("c");
    expect(onRecentre).toHaveBeenCalledTimes(3);
    // the centre itself offers no "centre on" button
    await user.click(screen.getByRole("button", { name: /Raju Iyer/ }));
    expect(within(await screen.findByRole("complementary")).queryByRole("button", { name: /Centre the fan/ })).not.toBeInTheDocument();
  });

  it("draws the chosen shape and the life years under each name", async () => {
    serve();
    const { container } = renderWithProviders(<AncestryChart kind="fan" rootId="p1" settings={{ ...DEFAULT_ANCESTRY, shape: "full" }} onSettings={() => undefined} />);
    await screen.findByRole("button", { name: /Mohan Iyer, 1955/ });
    expect(container.querySelector("svg[data-shape=full]")).not.toBeNull();
    expect(screen.getByLabelText("Fan shape")).toHaveValue("full");
    expect(within(container.querySelector('[data-slot="2"]') as HTMLElement).getByText("1955–2015")).toBeInTheDocument();
  });

  it("offers adding a parent from an empty slot only to members who may add relationships", async () => {
    serve();
    renderWithProviders(<AncestryChart kind="fan" rootId="p1" settings={DEFAULT_ANCESTRY} onSettings={() => undefined} />);
    const user = userEvent.setup();
    const gaps = await screen.findAllByRole("button", { name: "Add a parent of Mohan Iyer" });
    expect(gaps).toHaveLength(2); // slots 4 and 5: Mohan's father and mother
    await user.click(gaps[0]);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("keeps empty slots inert for a viewer", async () => {
    serve();
    renderWithProviders(<AncestryChart kind="fan" rootId="p1" settings={DEFAULT_ANCESTRY} onSettings={() => undefined} />, { tree: makeTree({ my_roles: ["VIEWER"], my_permissions: ["tree.read"] }) });
    await screen.findByRole("button", { name: /Mohan Iyer, 1955/ });
    expect(screen.queryByRole("button", { name: /Add a parent/ })).not.toBeInTheDocument();
  });
});

describe("fan-chart names", () => {
  const person = (id: string, name: string) => ({ id, display_name: name, profile_status: "deceased" as const, birth_display: "1900" });
  const node = (slot: number, name: string) => ({ slot, generation: Math.floor(Math.log2(slot)), side: "paternal" as const, hidden: false, person: person(`s${slot}`, name) });
  const deep: AncestryOut = {
    root_id: "s1",
    generations: 5,
    summary: "Ancestors over 5 generations.",
    missing_slots: [],
    nodes: [
      { ...node(1, "Aarav Venkataraman Pandey"), side: "self" },
      node(2, "Rohan Pandey"),
      node(3, "Priya"),
      node(8, "Ram Prasad Pandey"), // generation 3: previously clipped
      node(12, "Hari Shankar Tiwari"),
      node(16, "Venkataraman Subramaniam Iyer"), // generation 4
      node(32, "Chandrashekhar Bhattacharya"), // generation 5: the narrowest sectors
      node(33, "Om"),
    ],
  };

  it("fits each name inside its sector at every generation, keeping the full name accessible", async () => {
    mockFetch((url) => (url.includes("/viz/ancestry") ? deep : url.includes("/branches") ? [] : url.includes("render-jobs") ? [] : {}));
    renderWithProviders(<AncestryChart kind="fan" rootId="s1" settings={{ ...DEFAULT_ANCESTRY, generations: 5 }} onSettings={() => undefined} />);
    // the name as drawn: one line, or two (given names above the family name)
    const nameOf = (g: Element) => [...g.querySelectorAll('text[data-line="name"]')].map((l) => l.textContent).join(" ");
    const shown = (name: RegExp) => ({ textContent: nameOf(screen.getByRole("button", { name })) });
    // short names stay whole
    expect(nameOf(await screen.findByRole("button", { name: /^Rohan Pandey/ }))).toBe("Rohan Pandey");
    expect(shown(/^Priya/).textContent).toBe("Priya");
    expect(shown(/^Om,/).textContent).toBe("Om");
    // generation 3 shows the whole name, on two lines, like the rings inside it
    expect(shown(/^Ram Prasad Pandey/).textContent).toBe("Ram Prasad Pandey");
    expect([...screen.getByRole("button", { name: /^Ram Prasad Pandey/ }).querySelectorAll('text[data-line="name"]')].map((l) => l.textContent)).toEqual(["Ram Prasad", "Pandey"]);
    // long names degrade (smaller, abbreviated or cut) but are never cut mid-sector by a neighbour
    for (const [re, full] of [
      [/^Ram Prasad Pandey/, "Ram Prasad Pandey"],
      [/^Hari Shankar Tiwari/, "Hari Shankar Tiwari"],
      [/^Venkataraman Subramaniam Iyer/, "Venkataraman Subramaniam Iyer"],
      [/^Chandrashekhar Bhattacharya/, "Chandrashekhar Bhattacharya"],
    ] as const) {
      const g = screen.getByRole("button", { name: re });
      expect(g).toHaveAccessibleName(expect.stringContaining(full));
      const label = nameOf(g);
      expect(label.length).toBeGreaterThan(1);
      // the whole name, the name with the surname abbreviated, or a cut of that ending in "…"
      const abbreviated = abbreviateSurname(full);
      expect(label === full || label === abbreviated || (label.endsWith("…") && abbreviated.startsWith(label.slice(0, -1)))).toBe(true);
    }
    // the centre: first names above, family name whole below
    const centre = screen.getByRole("button", { name: /^Aarav Venkataraman Pandey/ });
    expect([...centre.querySelectorAll("text")].slice(0, 2).map((l) => l.textContent).join(" ")).toMatch(/^Aarav V.* Pandey$/);
    expect(shown(/^Venkataraman Subramaniam Iyer/).textContent).not.toBe("Venkataraman Subramaniam Iyer");
    expect(shown(/^Chandrashekhar Bhattacharya/).textContent).toMatch(/…$/);
    // every ring writes its names the same way, along the arc as the parents' ring does; only a sector
    // too narrow for a name along it without cutting letters (generation 5 here) writes it outward
    const fan = screen.getByRole("group", { name: "Fan chart" });
    const orient = (slot: number) => fan.querySelector(`[data-slot="${slot}"] [data-orient]`)?.getAttribute("data-orient");
    for (const slot of [2, 3, 8, 12, 16, 33]) expect(orient(slot)).toBe("arc");
    // every sector label is clipped to its own sector, with a unique clip path
    const svg = screen.getByRole("group", { name: "Fan chart" });
    // (the clip is on an unrotated wrapper: on the rotated <text> it would be rotated with it)
    expect(svg.querySelector("text[clip-path]")).toBeNull();
    const clipped = [...svg.querySelectorAll("g[clip-path]")];
    expect(clipped.length).toBeGreaterThanOrEqual(7);
    for (const g of clipped) expect(g.getAttribute("transform")).toBeNull();
    const ids = clipped.map((t) => t.getAttribute("clip-path")!.match(/url\(#(.+)\)/)![1]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(svg.querySelector(`clipPath[id="${id}"] path`)).not.toBeNull();
  });
});

describe("animated export", () => {
  const job = (over: Partial<RenderJobOut>): RenderJobOut => ({
    id: "j1",
    chart_type: "fan",
    output: "poster",
    status: "running",
    progress: 40,
    settings: {},
    renderer: null,
    error_code: null,
    error_message: null,
    created_at: "2026-10-02T10:00:00Z",
    started_at: null,
    finished_at: null,
    artifacts: [],
    mine: true,
    ...over,
  });

  it("queues a render with the chosen output, shows progress and failures", async () => {
    const fetch = mockFetch((url, init) => {
      if (url.includes("/render-jobs") && init?.method === "POST") return job({ status: "queued", progress: 0 });
      if (url.includes("/render-jobs")) return [job({}), job({ id: "j2", status: "failed", error_code: "render_timeout" })];
      return {};
    });
    renderWithProviders(<AnimatedExport chartType="fan" settings={{ root_person_id: "p1", generations: 4 }} />);
    const user = userEvent.setup();
    expect(await screen.findByRole("progressbar", { name: "Rendering progress" })).toHaveAttribute("value", "40");
    expect(screen.getByText("It could not be made. It took too long. Try fewer generations.")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Make"), "mp4");
    await user.selectOptions(screen.getByLabelText("Style"), "dusk");
    await user.click(screen.getByRole("button", { name: "Create video" }));
    await waitFor(() =>
      expect(bodyOf(fetch, (u, i) => u.endsWith("/render-jobs") && i?.method === "POST")).toEqual({
        chart_type: "fan",
        output: "mp4",
        settings: { root_person_id: "p1", generations: 4, music: true, theme: "dusk", locale: "en", title: null, include_living_details: false, include_minors: false },
      }),
    );
  });

  it("offers music only for a video in which the family grows, and sends the choice", async () => {
    const fetch = mockFetch((url, init) => (url.includes("/render-jobs") && init?.method === "POST" ? job({}) : []));
    const user = userEvent.setup();
    const { unmount } = renderWithProviders(<AnimatedExport chartType="family_tree" settings={{}} />);
    await user.selectOptions(await screen.findByLabelText("Make"), "poster");
    expect(screen.queryByRole("checkbox", { name: /Soft music/ })).toBeNull(); // a picture has no sound
    await user.selectOptions(screen.getByLabelText("Make"), "mp4");
    const box = screen.getByRole("checkbox", { name: /Soft music/ });
    expect(box).toBeChecked();
    await user.click(box);
    await user.click(screen.getByRole("button", { name: "Create video" }));
    await waitFor(() => expect(bodyOf(fetch, (u, i) => u.endsWith("/render-jobs") && i?.method === "POST")).toMatchObject({ settings: { music: false } }));
    unmount();
    renderWithProviders(<AnimatedExport chartType="event_timeline" settings={{}} />);
    await user.selectOptions(await screen.findByLabelText("Make"), "mp4");
    expect(screen.queryByRole("checkbox", { name: /Soft music/ })).toBeNull();
  });

  it("asks for living people's details and children only as someone who manages privacy, and only when told to", async () => {
    const fetch = mockFetch((url, init) => (url.includes("/render-jobs") && init?.method === "POST" ? job({}) : []));
    const sent = () => (bodyOf(fetch, (u, i) => u.endsWith("/render-jobs") && i?.method === "POST") as { settings: Record<string, unknown> }).settings;
    const user = userEvent.setup();
    const { unmount } = renderWithProviders(<AnimatedExport chartType="fan" settings={{}} />);
    const box = await screen.findByRole("checkbox", { name: /Include children under 18/ });
    expect(box).not.toBeChecked();
    await user.click(box);
    await user.click(screen.getByRole("button", { name: "Create preview" }));
    await waitFor(() => expect(sent()).toMatchObject({ include_minors: true, include_living_details: false }));
    unmount();
    renderWithProviders(<AnimatedExport chartType="fan" settings={{}} />, { tree: makeTree({ my_roles: ["VIEWER"], my_permissions: ["tree.read"] }) });
    expect(await screen.findByText(/Children under 18 are left out/)).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("says what a film leaves out, how long it is kept, and why one was removed", async () => {
    const artifacts = [{ id: "a1", kind: "video_mp4", mime_type: "video/mp4", size_bytes: 9, width: 1, height: 1, duration_s: 1 }] as RenderJobOut["artifacts"];
    mockFetch(() => [
      job({ id: "a", status: "succeeded", output: "mp4", artifacts, expires_at: "2027-03-26T10:00:00Z", notes: { people: 500, people_named: 158, people_summarised: 342, minors_left_out: 1 } }),
      job({ id: "b", status: "withdrawn", error_code: "withdrawn" }),
      job({ id: "c", status: "succeeded", output: "mp4", artifacts, expired: true }),
    ]);
    renderWithProviders(<AnimatedExport chartType="fan" settings={{}} />);
    expect(await screen.findByText("342 more people are in the closing picture, without a closer look")).toBeInTheDocument();
    expect(screen.getByText("1 child under 18 is left out")).toBeInTheDocument();
    expect(screen.getByText(/Kept here until 26 Mar(ch)? 2027/)).toBeInTheDocument();
    expect(screen.getByText(/Removed, because someone or something in it was deleted/)).toBeInTheDocument();
    expect(screen.getByText(/no longer kept/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Download MP4" })).toHaveLength(1);
  });

  it("explains when rendering is not enabled on the server", async () => {
    mockFetch((url, init) =>
      url.includes("/render-jobs") && init?.method === "POST"
        ? jsonResponse({ error: { code: "render_unavailable", message: "x" } }, 503)
        : [],
    );
    renderWithProviders(<AnimatedExport chartType="lifespan" settings={{}} />);
    await userEvent.setup().click(await screen.findByRole("button", { name: "Create preview" }));
    expect(await screen.findByText("Moving pictures of the tree are not available yet.")).toBeInTheDocument();
  });
});
