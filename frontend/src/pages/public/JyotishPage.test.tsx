import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../../App";
import en from "../../i18n/locales/en.json";
import hi from "../../i18n/locales/hi.json";
import { jsonResponse, renderWithProviders } from "../../test/utils";
import { JYOTISH_HORA, JYOTISH_KEEPING, JYOTISH_PANCHANG, jyotishKeys } from "./JyotishPage";

type Tree = { [k: string]: string | Tree };
const lookup = (o: Tree, key: string): unknown => key.split(".").reduce<unknown>((v, part) => (v as Tree | undefined)?.[part], o);

function stubSignedOut() {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      calls.push(url);
      if (url.endsWith("/auth/me")) return jsonResponse({ error: { code: "unauthenticated", message: "Authentication required" } }, 401);
      if (url.endsWith("/public/site-impact")) return jsonResponse({ family_trees: 0, unique_visitors_30d: null });
      return jsonResponse([]);
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Jyotish guide", () => {
  it("has every key it reads, as non-empty text, in English and Hindi", () => {
    for (const key of jyotishKeys()) {
      for (const [lang, data] of [["en", en], ["hi", hi]] as const) {
        const value = lookup(data as Tree, key);
        expect(typeof value, `${lang} ${key}`).toBe("string");
        expect((value as string).trim(), `${lang} ${key}`).not.toBe("");
      }
    }
  });

  it("is public: a signed-out visitor reads it at /jyotish without any family data being requested", async () => {
    const calls = stubSignedOut();
    renderWithProviders(<App />, { tree: null, route: "/jyotish" });
    expect(await screen.findByRole("heading", { level: 1, name: /The stars your family remembered/ }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Welcome back" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "The twenty-seven nakshatras" })).getAllByRole("listitem")).toHaveLength(27);
    expect(within(screen.getByRole("list", { name: "The twelve rashis" })).getAllByRole("listitem")).toHaveLength(12);
    for (const p of JYOTISH_PANCHANG) expect(screen.getByText(en.jyotish.panchang.items[p].title)).toBeInTheDocument();
    for (const k of JYOTISH_KEEPING) expect(screen.getByRole("heading", { level: 3, name: en.jyotish.keeping.items[k.key].title })).toBeInTheDocument();
    // It says plainly what the app does not do.
    expect(screen.getByText(/does not cast charts, make predictions or match horoscopes — that is what Hora is for/)).toBeInTheDocument();
    const hora = screen.getByRole("list", { name: "What Hora does" });
    for (const h of JYOTISH_HORA) expect(within(hora).getByRole("heading", { level: 3, name: en.jyotish.hora.items[h.key].title })).toBeInTheDocument();
    // Nothing on the page looks like a birth-details form that does not work (audit item 7).
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/Calculate/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 }).closest("section")!.querySelectorAll("dl, form, input")).toHaveLength(0);
    expect(screen.getByRole("link", { name: "Explore the nakshatras" })).toHaveAttribute("href", "#nakshatras");
    for (const link of screen.getAllByRole("link", { name: /Begin your family tree|Start your tree/ })) expect(link).toHaveAttribute("href", "/register");
    expect(calls.every((u) => u.endsWith("/auth/me"))).toBe(true);
  });

  it("is reached from the footer and the nakshatra story on the guides page", async () => {
    stubSignedOut();
    renderWithProviders(<App />, { tree: null, route: "/guides" });
    await screen.findByRole("heading", { level: 1, name: /rituals, words and records/ });
    for (const link of screen.getAllByRole("link", { name: "Jyotish" })) expect(link).toHaveAttribute("href", "/jyotish");
    const more = screen.getByRole("link", { name: /Read the Jyotish guide/ });
    expect(more).toHaveAttribute("href", "/jyotish");
    await userEvent.click(more);
    expect(await screen.findByRole("heading", { level: 1, name: /The stars your family remembered/ }, { timeout: 5000 })).toBeInTheDocument();
  });
});

describe("Jyotish on a phone and in motion", () => {
  it("lets the reader stop the moving sky and start it again", async () => {
    stubSignedOut();
    renderWithProviders(<App />, { tree: null, route: "/jyotish" });
    const sky = (await screen.findByRole("heading", { level: 1 })).closest("section")!;
    expect(sky).toHaveAttribute("data-sky", "moving");
    await userEvent.click(screen.getByRole("button", { name: "Stop the moving sky" }));
    expect(sky).toHaveAttribute("data-sky", "still");
    await userEvent.click(screen.getByRole("button", { name: "Let the sky move" }));
    expect(sky).toHaveAttribute("data-sky", "moving");
    // a handful of moving layers, not one animation per star
    expect(sky.innerHTML.match(/animate-twinkle/g)!.length).toBeLessThanOrEqual(6);
  });

  it("folds the long reference lists on a phone until they are asked for", async () => {
    stubSignedOut();
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("max-width"), media: query, addEventListener() {}, removeEventListener() {} }));
    renderWithProviders(<App />, { tree: null, route: "/jyotish" });
    await screen.findByRole("heading", { level: 1 });
    const fold = screen.getByText("All 27 nakshatras").closest("details")!;
    expect(fold.open).toBe(false);
    expect(document.querySelectorAll("details:not([open])")).toHaveLength(4);
    await userEvent.click(screen.getByText("All 27 nakshatras"));
    expect(fold.open).toBe(true);
  });
});

describe("Hora link", () => {
  it("says it is coming soon while no Hora address is configured", async () => {
    stubSignedOut();
    vi.stubEnv("VITE_HORA_URL", "");
    renderWithProviders(<App />, { tree: null, route: "/jyotish" });
    expect(await screen.findByText("Kundali calculation is coming soon.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Open Hora/ })).not.toBeInTheDocument();
  });

  it("opens the configured Hora address in a new tab, carrying nothing from Vanshavali", async () => {
    stubSignedOut();
    vi.stubEnv("VITE_HORA_URL", "https://hora.example.org");
    renderWithProviders(<App />, { tree: null, route: "/jyotish" });
    // in the hero and in the Hora section
    const links = await screen.findAllByRole("link", { name: /Open Hora/ });
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveAttribute("href", "https://hora.example.org/");
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
    expect(screen.queryByText(/coming soon/)).not.toBeInTheDocument();
  });

  it("does not link an address that is not HTTPS", async () => {
    stubSignedOut();
    vi.stubEnv("VITE_HORA_URL", "javascript:alert(1)");
    renderWithProviders(<App />, { tree: null, route: "/jyotish" });
    expect(await screen.findByText("Kundali calculation is coming soon.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Open Hora/ })).not.toBeInTheDocument();
  });
});
