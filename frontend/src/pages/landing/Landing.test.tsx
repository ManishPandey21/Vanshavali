import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../../App";
import i18n from "../../i18n";
import { jsonResponse, renderWithProviders } from "../../test/utils";

const user = { id: "u1", email: "a@example.com", display_name: "A", preferred_language: "en", created_at: "2026-01-01T00:00:00Z", mfa_enabled: false };

function stubApi(signedIn: boolean, impact: { family_trees: number; unique_visitors_30d: number | null } = { family_trees: 1234, unique_visitors_30d: null }) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      calls.push(url);
      if (url.endsWith("/auth/me")) {
        return signedIn ? jsonResponse(user) : jsonResponse({ error: { code: "unauthenticated", message: "Authentication required" } }, 401);
      }
      if (url.endsWith("/public/site-impact")) return jsonResponse(impact);
      return jsonResponse([]);
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});

describe("landing page", () => {
  it("is what a signed-out visitor sees at the home page, with a way to start and to sign in", async () => {
    const calls = stubApi(false);
    renderWithProviders(<App />, { tree: null, route: "/" });
    expect(await screen.findByRole("heading", { level: 1, name: /Preserving the Threads of Tradition/ })).toBeInTheDocument();
    expect(screen.getAllByText("॥ वसुधैव कुटुम्बकम् ॥").length).toBeGreaterThan(0);
    for (const link of screen.getAllByRole("link", { name: /Begin your family tree/ })) expect(link).toHaveAttribute("href", "/login");
    expect(screen.getAllByRole("link", { name: "Sign in" })[0]).toHaveAttribute("href", "/login");
    expect(screen.getByText(/for preserving Indian family heritage/)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Tambool offering/ })).toBeInTheDocument();
    // without IntersectionObserver (jsdom) the family tree shows finished, kinship included
    expect(screen.getByRole("img", { name: /family tree growing generation by generation/ })).toBeInTheDocument();
    expect(screen.getByText("Suresh is Aarav's दादा (dādā) — his father's father")).toBeInTheDocument();
    // Static page: it asks only who is signed in and the public aggregate counts, never for family data.
    expect(calls.every((u) => u.endsWith("/auth/me") || u.endsWith("/public/site-impact"))).toBe(true);
  });

  it("does not replace the signed-in home page", async () => {
    stubApi(true);
    renderWithProviders(<App />, { tree: null, route: "/" });
    expect(await screen.findByRole("heading", { name: "Your family trees" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: /Preserving the threads/i })).not.toBeInTheDocument();
  });

  it("stays reachable at /about when signed in, pointing back to the user's trees", async () => {
    stubApi(true);
    renderWithProviders(<App />, { tree: null, route: "/about" });
    expect(await screen.findByRole("heading", { level: 1, name: /Preserving the threads/i })).toBeInTheDocument();
    expect((await screen.findAllByRole("link", { name: /Go to my family trees/ }))[0]).toHaveAttribute("href", "/");
    expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
  });

  it("still sends signed-out visitors of private pages to sign in", async () => {
    stubApi(false);
    renderWithProviders(<App />, { tree: null, route: "/account" });
    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  });

  it("lets a visitor plant three generations before signing up, keeping the names in this tab only", async () => {
    const calls = stubApi(false);
    renderWithProviders(<App />, { tree: null, route: "/" });
    expect(await screen.findByRole("link", { name: /Try it now/ })).toHaveAttribute("href", "#plant");
    const preview = screen.getByRole("list", { name: "Preview of your family tree" });
    expect(screen.getByText(/Start with your own name/)).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/Your name/), "Aarav Sharma");
    expect(screen.getByLabelText(/Your father's name/)).toHaveAttribute("placeholder", "e.g. Ramesh Sharma");
    await userEvent.type(screen.getByLabelText(/Your father's name/), "Ramesh Sharma");
    await userEvent.type(screen.getByLabelText(/Your mother's name/), "Sunita Sharma");
    await userEvent.type(screen.getByLabelText(/Your grandfather's name/), "Suresh Sharma");

    for (const name of ["Aarav Sharma", "Ramesh Sharma", "Sunita Sharma", "Suresh Sharma"]) expect(within(preview).getByText(name)).toBeInTheDocument();
    expect(screen.getByText("The Sharma family")).toBeInTheDocument();
    expect(screen.getByText("Three generations of Sharma — your vanshavali has begun.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Save my family tree/ })).toHaveAttribute("href", "/register");
    expect(JSON.parse(window.sessionStorage.getItem("vsh.treeDraft") ?? "{}")).toMatchObject({ self: "Aarav Sharma", grandfather: "Suresh Sharma" });
    // typing names sends nothing anywhere
    expect(calls.every((u) => u.endsWith("/auth/me") || u.endsWith("/public/site-impact"))).toBe(true);
    expect(calls.some((u) => u.includes("Sharma"))).toBe(false);

    await userEvent.click(screen.getByRole("button", { name: "Clear names" }));
    expect(window.sessionStorage.getItem("vsh.treeDraft")).toBeNull();
    expect(within(preview).queryByText("Aarav Sharma")).not.toBeInTheDocument();
  });

  it("explains how to begin in three steps, each leading somewhere real", async () => {
    stubApi(false);
    renderWithProviders(<App />, { tree: null, route: "/" });
    const how = await screen.findByRole("region", { name: /Your family's story, in three simple steps/ });
    const steps = within(how).getAllByRole("listitem");
    expect(steps.map((li) => within(li).getByRole("heading", { level: 3 }).textContent)).toEqual([
      "Plant the seed",
      "Gather the elders' memories",
      "Invite the family",
    ]);
    // each step's action goes to something that exists: the planter on this page, sign-in, the privacy section
    expect(within(steps[0]!).getByRole("link", { name: /Plant your tree now/ })).toHaveAttribute("href", "#plant");
    expect(within(steps[1]!).getByRole("link", { name: /Begin your family tree/ })).toHaveAttribute("href", "/login");
    expect(within(steps[2]!).getByRole("link", { name: /How we keep it private/ })).toHaveAttribute("href", "#trust");
    expect(document.getElementById("plant")).not.toBeNull();
    expect(document.getElementById("trust")).not.toBeNull();
  });

  it("states the four privacy promises the server enforces, with a way to start", async () => {
    stubApi(false);
    renderWithProviders(<App />, { tree: null, route: "/" });
    const trust = await screen.findByRole("region", { name: /Your family's trust, kept with care/ });
    expect(within(trust).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Private and invite-only",
      "Living relatives protected",
      "You decide who sees what",
      "Your records stay yours",
    ]);
    expect(within(trust).getByText(/shown only to tree admins/)).toBeInTheDocument();
    expect(within(trust).getByText(/marked public one by one/)).toBeInTheDocument();
    expect(within(trust).getByRole("link", { name: /Begin your family tree/ })).toHaveAttribute("href", "/login");
    // the footer can jump to both new sections (the header row is kept to its five links)
    expect(screen.getAllByRole("link", { name: "How it works" })[0]).toHaveAttribute("href", "#how");
    expect(screen.getAllByRole("link", { name: "Privacy" })[0]).toHaveAttribute("href", "#trust");
  });

  it("renders the new sections in Hindi without repeating the trust word", async () => {
    stubApi(false);
    await i18n.changeLanguage("hi");
    try {
      renderWithProviders(<App />, { tree: null, route: "/" });
      expect(await screen.findByRole("region", { name: /आपके परिवार की कहानी/ })).toBeInTheDocument();
      const trust = screen.getByRole("region", { name: /आपके परिवार का भरोसा/ });
      expect(within(trust).getByText("विश्वास से सुरक्षित")).toBeInTheDocument();
      expect(within(trust).queryByText("॥ विश्वास ॥")).not.toBeInTheDocument();
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("shows aggregate community counts only, hiding the visitor estimate while measurement is off", async () => {
    stubApi(false);
    renderWithProviders(<App />, { tree: null, route: "/" });
    const section = (await screen.findByRole("heading", { name: "Our growing community" })).closest("section")!;
    expect(await within(section).findByText("1,234")).toBeInTheDocument();
    expect(within(section).queryByText(/Unique visiting browsers/)).not.toBeInTheDocument();
  });

  it("shows the 30-day browser estimate when the server reports one", async () => {
    stubApi(false, { family_trees: 3, unique_visitors_30d: 42 });
    renderWithProviders(<App />, { tree: null, route: "/" });
    const section = (await screen.findByRole("heading", { name: "Our growing community" })).closest("section")!;
    expect(await within(section).findByText("42")).toBeInTheDocument();
    expect(within(section).getByText(/Unique visiting browsers/)).toBeInTheDocument();
    const footer = screen.getAllByRole("contentinfo").at(-1)!;
    expect(within(footer).getByText("Unique visiting browsers · last 30 days")).toBeInTheDocument();
    expect(within(footer).getByText("42")).toBeInTheDocument();
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("/public/site-impact"))).toHaveLength(1);
  });

  it("keeps the footer counter visible when measurement is unavailable, without inventing a zero", async () => {
    stubApi(false);
    renderWithProviders(<App />, { tree: null, route: "/" });
    const footer = (await screen.findAllByRole("contentinfo")).at(-1)!;
    expect(await within(footer).findByText("Currently unavailable")).toBeInTheDocument();
    expect(within(footer).getByText("Unique visiting browsers · last 30 days")).toBeInTheDocument();
    expect(within(footer).queryByText("0")).not.toBeInTheDocument();
  });

  it("keeps the page usable when the visitor statistics request fails", async () => {
    stubApi(false);
    const originalFetch = fetch;
    vi.stubGlobal("fetch", vi.fn((...args: Parameters<typeof fetch>) =>
      String(args[0]).endsWith("/public/site-impact")
        ? Promise.reject(new TypeError("Network unavailable"))
        : originalFetch(...args),
    ));
    renderWithProviders(<App />, { tree: null, route: "/" });
    const footer = (await screen.findAllByRole("contentinfo")).at(-1)!;
    expect(await within(footer).findByText("Currently unavailable")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: /Preserving the Threads of Tradition/ })).toBeInTheDocument();
  });

  it("shows a genuine zero visitor count in the Hindi footer", async () => {
    stubApi(false, { family_trees: 3, unique_visitors_30d: 0 });
    await i18n.changeLanguage("hi");
    try {
      renderWithProviders(<App />, { tree: null, route: "/" });
      const footer = (await screen.findAllByRole("contentinfo")).at(-1)!;
      expect(await within(footer).findByText("0")).toBeInTheDocument();
      expect(within(footer).getByText("पिछले ३० दिनों के विशिष्ट ब्राउज़र आगंतुक")).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("offers the preset amounts but no checkout until one is configured, and validates other amounts", async () => {
    stubApi(false);
    renderWithProviders(<App />, { tree: null, route: "/" });
    const section = (await screen.findByRole("heading", { name: "Our growing community" })).closest("section")!;
    const group = within(section).getByRole("group", { name: "Choose an amount" });
    for (const label of ["₹10", "₹50", "₹100", "₹1,000", "₹10,000", "Other amount"]) {
      expect(within(group).getByRole("radio", { name: label })).toBeInTheDocument();
    }
    expect(within(group).getByRole("radio", { name: "₹100" })).toBeChecked();
    // No VITE_DONATION_LINK_* in tests: nothing to pay, and nothing pretends otherwise.
    expect(within(section).queryByRole("link", { name: /Contribute/ })).not.toBeInTheDocument();
    expect(within(section).getByText(/not available yet/)).toBeInTheDocument();

    await userEvent.click(within(group).getByRole("radio", { name: "Other amount" }));
    const input = within(section).getByLabelText("Your contribution (₹)");
    await userEvent.type(input, "10.5");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(within(section).getByText(/Enter a whole-rupee amount/)).toBeInTheDocument();
    await userEvent.clear(input);
    await userEvent.type(input, "250");
    expect(input).toHaveAttribute("aria-invalid", "false");
    expect(within(section).queryByRole("link", { name: /secure payment page/ })).not.toBeInTheDocument();
  });
});
