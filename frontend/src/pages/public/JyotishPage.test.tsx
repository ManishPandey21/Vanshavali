import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../../App";
import en from "../../i18n/locales/en.json";
import hi from "../../i18n/locales/hi.json";
import { jsonResponse, renderWithProviders } from "../../test/utils";
import { JYOTISH_KEEPING, JYOTISH_PANCHANG, jyotishKeys } from "./JyotishPage";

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
    expect(screen.getByText(/does not cast charts, make predictions or match horoscopes/)).toBeInTheDocument();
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
