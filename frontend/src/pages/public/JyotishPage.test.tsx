import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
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
    expect(await screen.findByRole("heading", { level: 1, name: /The stars your family remembered/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Welcome back" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "The twenty-seven nakshatras" })).getAllByRole("listitem")).toHaveLength(27);
    expect(within(screen.getByRole("list", { name: "The twelve rashis" })).getAllByRole("listitem")).toHaveLength(12);
    for (const p of JYOTISH_PANCHANG) expect(screen.getByText(en.jyotish.panchang.items[p].title)).toBeInTheDocument();
    for (const k of JYOTISH_KEEPING) expect(screen.getByRole("heading", { level: 3, name: en.jyotish.keeping.items[k.key].title })).toBeInTheDocument();
    // It says plainly what the app does not do.
    expect(screen.getByText(/does not cast charts, make predictions or match horoscopes — that is what Hora is for/)).toBeInTheDocument();
    const hora = screen.getByRole("list", { name: "What Hora does" });
    for (const h of JYOTISH_HORA) expect(within(hora).getByRole("heading", { level: 3, name: en.jyotish.hora.items[h.key].title })).toBeInTheDocument();
    // The hero card shows what Hora asks for; it collects nothing itself.
    expect(screen.getByRole("heading", { level: 2, name: "Calculate a kundali in Hora" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Explore the nakshatras" })).toHaveAttribute("href", "#nakshatras");
    for (const link of screen.getAllByRole("link", { name: /Begin your family tree|Start your tree/ })) expect(link).toHaveAttribute("href", "/login");
    expect(calls.every((u) => u.endsWith("/auth/me"))).toBe(true);
  });

  it("is reached from the landing page header, footer and the nakshatra story", async () => {
    stubSignedOut();
    renderWithProviders(<App />, { tree: null, route: "/" });
    await screen.findByRole("heading", { level: 1, name: /Preserving the Threads of Tradition/ });
    const header = screen.getByRole("navigation", { name: "Page sections" });
    expect(within(header).getByRole("link", { name: "Jyotish" })).toHaveAttribute("href", "/jyotish");
    expect(screen.getAllByRole("link", { name: "Jyotish" })).toHaveLength(2);
    const more = screen.getByRole("link", { name: /Read the Jyotish guide/ });
    expect(more).toHaveAttribute("href", "/jyotish");
    await userEvent.click(more);
    expect(await screen.findByRole("heading", { level: 1, name: /The stars your family remembered/ })).toBeInTheDocument();
  });
});

describe("Hora link", () => {
  it("says it is coming soon while no Hora address is configured", async () => {
    stubSignedOut();
    vi.stubEnv("VITE_HORA_URL", "");
    renderWithProviders(<App />, { tree: null, route: "/jyotish" });
    expect(await screen.findByText("Link to Hora coming soon")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Open Hora/ })).not.toBeInTheDocument();
    // The hero's Calculate button leads to the Hora section, which says it is coming soon.
    expect(screen.getByRole("link", { name: "Calculate" })).toHaveAttribute("href", "#hora");
  });

  it("opens the configured Hora address in a new tab, carrying nothing from Vanshavali", async () => {
    stubSignedOut();
    vi.stubEnv("VITE_HORA_URL", "https://hora.example.org");
    renderWithProviders(<App />, { tree: null, route: "/jyotish" });
    const link = await screen.findByRole("link", { name: /Open Hora/ });
    expect(link).toHaveAttribute("href", "https://hora.example.org/");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    const calculate = screen.getByRole("link", { name: /Calculate/ });
    expect(calculate).toHaveAttribute("href", "https://hora.example.org/");
    expect(calculate).toHaveAttribute("target", "_blank");
    expect(calculate).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.queryByText("Link to Hora coming soon")).not.toBeInTheDocument();
  });

  it("does not link an address that is not HTTPS", async () => {
    stubSignedOut();
    vi.stubEnv("VITE_HORA_URL", "javascript:alert(1)");
    renderWithProviders(<App />, { tree: null, route: "/jyotish" });
    expect(await screen.findByText("Link to Hora coming soon")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Open Hora/ })).not.toBeInTheDocument();
  });
});

function scrollPage(y: number) {
  Object.defineProperty(window, "scrollY", { value: y, configurable: true });
  act(() => {
    fireEvent.scroll(window);
  });
}

describe("floating Donate button", () => {
  afterEach(() => scrollPage(0));

  it("on the landing page appears once the visitor scrolls, and jumps to the support section", async () => {
    stubSignedOut();
    renderWithProviders(<App />, { tree: null, route: "/" });
    await screen.findByRole("heading", { level: 1, name: /Preserving the Threads of Tradition/ });
    // At the top it stays out of the way of the hero's own buttons (and of keyboard and screen-reader users).
    expect(screen.queryByRole("link", { name: "Donate" })).not.toBeInTheDocument();
    scrollPage(2000);
    expect(screen.getByRole("link", { name: "Donate" })).toHaveAttribute("href", "#support");
  });

  it("on the Jyotish page leads to the landing page's support section", async () => {
    stubSignedOut();
    renderWithProviders(<App />, { tree: null, route: "/jyotish" });
    await screen.findByRole("heading", { level: 1, name: /The stars your family remembered/ });
    scrollPage(2000);
    const donate = screen.getByRole("link", { name: "Donate" });
    expect(donate).toHaveAttribute("href", "/about#support");
    await userEvent.click(donate);
    expect(await screen.findByRole("heading", { level: 2, name: "Our growing community" })).toBeInTheDocument();
  });
});
