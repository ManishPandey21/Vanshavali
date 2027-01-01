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
  window.localStorage.clear();
});

describe("landing page", () => {
  it("is what a signed-out visitor sees at the home page, with a way to start and to sign in", async () => {
    const calls = stubApi(false);
    renderWithProviders(<App />, { tree: null, route: "/" });
    expect(await screen.findByRole("heading", { level: 1, name: /Preserving the Threads of Tradition/ })).toBeInTheDocument();
    expect(screen.getAllByText("॥ वसुधैव कुटुम्बकम् ॥").length).toBeGreaterThan(0);
    for (const link of screen.getAllByRole("link", { name: /Begin your family tree|Start your tree/ })) expect(link).toHaveAttribute("href", "/register");
    expect(screen.getAllByRole("link", { name: "Sign in" })[0]).toHaveAttribute("href", "/login");
    expect(screen.getByText(/for preserving Indian family heritage/)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /bronze Ganesha/ })).toBeInTheDocument();
    // without IntersectionObserver (jsdom) the family tree shows finished, kinship included
    expect(screen.getByRole("img", { name: /family tree growing generation by generation/ })).toBeInTheDocument();
    expect(screen.getByText("Suresh is Aarav's दादा (dādā) — his father's father")).toBeInTheDocument();
    // Static page: it asks only who is signed in and the public aggregate counts, never for family data.
    expect(calls.every((u) => u.endsWith("/auth/me") || u.endsWith("/public/site-impact"))).toBe(true);
  });

  it("does not replace the signed-in home page", async () => {
    stubApi(true);
    renderWithProviders(<App />, { tree: null, route: "/" });
    expect(await screen.findByRole("heading", { name: "Your family trees" }, { timeout: 5000 })).toBeInTheDocument();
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

  it("lets a visitor plant three generations before signing up, keeping the names in this browser only", async () => {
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
    expect(JSON.parse(window.localStorage.getItem("vsh.treeDraft") ?? "{}")).toMatchObject({ self: "Aarav Sharma", grandfather: "Suresh Sharma" });
    // typing names sends nothing anywhere
    expect(calls.every((u) => u.endsWith("/auth/me") || u.endsWith("/public/site-impact"))).toBe(true);
    expect(calls.some((u) => u.includes("Sharma"))).toBe(false);

    await userEvent.click(screen.getByRole("button", { name: "Clear names" }));
    expect(window.localStorage.getItem("vsh.treeDraft")).toBeNull();
    expect(within(preview).queryByText("Aarav Sharma")).not.toBeInTheDocument();
  });

  it("keeps a long name whole in the preview, and a tap on a card leads to its field", async () => {
    stubApi(false);
    renderWithProviders(<App />, { tree: null, route: "/" });
    const long = "Venkatanarasimharajuvaripeta Subrahmanyeswara Chattopadhyaya";
    const preview = await screen.findByRole("list", { name: "Preview of your family tree" });
    const field = screen.getByLabelText(/Your father's name/);
    await userEvent.type(field, long);
    const shown = within(preview).getByText(long);
    expect(shown.className).not.toMatch(/truncate|line-clamp/);
    await userEvent.click(screen.getByLabelText(/Your name/));
    await userEvent.click(shown);
    expect(field).toHaveFocus();
  });

  it("does not say the Hindi kinship word twice on the Hindi page", async () => {
    stubApi(false);
    await i18n.changeLanguage("hi");
    try {
      renderWithProviders(<App />, { tree: null, route: "/" });
      const preview = await screen.findByRole("list", { name: i18n.t("landing.plant.previewLabel") });
      for (const word of ["पिता", "माता", "दादा"]) expect(within(preview).getAllByText(new RegExp(word))).toHaveLength(1);
      expect(preview.textContent).not.toMatch(/(पिता|माता|दादा)\s*·?\s*\1/);
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("offers the text-size control in the footer and the phone menu", async () => {
    stubApi(false);
    renderWithProviders(<App />, { tree: null, route: "/" });
    await userEvent.click(await screen.findByRole("button", { name: "Open menu" }));
    expect(screen.getAllByRole("group", { name: "Text size" })).toHaveLength(2);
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
    // each step's action goes to something that exists: the planter on this page, registration, the privacy section
    expect(within(steps[0]!).getByRole("link", { name: /Plant your tree now/ })).toHaveAttribute("href", "#plant");
    expect(within(steps[1]!).getByRole("link", { name: /Begin your family tree/ })).toHaveAttribute("href", "/register");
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

  it("shows the number of family trees only once it is worth showing", async () => {
    stubApi(false, { family_trees: 11, unique_visitors_30d: 107 });
    const { unmount } = renderWithProviders(<App />, { tree: null, route: "/" });
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByText(/family trees have begun here/)).not.toBeInTheDocument();
    expect(screen.queryByText(/107|visiting browsers/)).not.toBeInTheDocument();
    unmount();
    stubApi(false, { family_trees: 1234, unique_visitors_30d: 107 });
    renderWithProviders(<App />, { tree: null, route: "/" });
    expect(await screen.findByText("1,234 family trees have begun here.")).toBeInTheDocument();
    expect(screen.queryByText(/visiting browsers/)).not.toBeInTheDocument();
  });

  it("keeps the ritual chapters, articles and timeline on the guides page", async () => {
    stubApi(false);
    const { unmount } = renderWithProviders(<App />, { tree: null, route: "/" });
    expect(await screen.findByRole("link", { name: /Read all the guides/ })).toHaveAttribute("href", "/guides");
    expect(document.getElementById("timeline")).toBeNull();
    unmount();
    renderWithProviders(<App />, { tree: null, route: "/guides" });
    expect(await screen.findByRole("heading", { level: 1, name: /rituals, words and records/ })).toBeInTheDocument();
    for (const id of ["traditions", "stories", "timeline", "keepers"]) expect(document.getElementById(id)).not.toBeNull();
  });

  it("opens a phone menu with the sections, Jyotish and registration, and closes it with Escape", async () => {
    stubApi(false);
    renderWithProviders(<App />, { tree: null, route: "/" });
    const button = await screen.findByRole("button", { name: "Open menu" });
    await userEvent.click(button);
    const menu = screen.getByRole("navigation", { name: "Menu" });
    expect(within(menu).getByRole("link", { name: "Jyotish" })).toHaveAttribute("href", "/jyotish");
    expect(within(menu).getByRole("link", { name: /Begin your family tree/ })).toHaveAttribute("href", "/register");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("navigation", { name: "Menu" })).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });
});

describe("donations", () => {
  it("always offers Donate, and says checkout opens soon until one is configured", async () => {
    stubApi(false);
    const { unmount } = renderWithProviders(<App />, { tree: null, route: "/" });
    await screen.findByRole("heading", { level: 1 });
    // the navbar's button and the one floating in the corner both lead to /support
    const donate = screen.getAllByRole("link", { name: "Donate" });
    expect(donate.length).toBe(2);
    for (const link of donate) expect(link).toHaveAttribute("href", "/support");
    expect(screen.getByTestId("floating-donate")).toHaveClass("fixed", "right-4");
    expect(screen.queryByText(/₹/)).not.toBeInTheDocument();
    unmount();
    // no amount is offered when nothing can take it (audit A2); the page leads to people who can help
    renderWithProviders(<App />, { tree: null, route: "/support" });
    expect(await screen.findByRole("heading", { level: 1, name: "Support Vanshavali" })).toBeInTheDocument();
    expect(screen.getByText(/Online contributions open soon/)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Choose an amount" })).not.toBeInTheDocument();
    expect(screen.queryByText(/₹/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Contact us" })).toHaveAttribute("href", "/contact");
    // the floating button is not drawn on the page it leads to
    expect(screen.queryByTestId("floating-donate")).not.toBeInTheDocument();
  });

  it("offers the amounts once a checkout is configured", async () => {
    vi.stubEnv("VITE_DONATION_LINK_100", "https://rzp.io/l/hundred");
    stubApi(false);
    renderWithProviders(<App />, { tree: null, route: "/support" });
    expect(await screen.findByRole("heading", { level: 1, name: "Support Vanshavali" })).toBeInTheDocument();
    const group = screen.getByRole("group", { name: "Choose an amount" });
    await userEvent.click(within(group).getByRole("radio", { name: "Other amount" }));
    const input = screen.getByLabelText("Your contribution (₹)");
    await userEvent.type(input, "10.5");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("link", { name: "Support Vanshavali" })).toHaveAttribute("href", "/support");
    vi.unstubAllEnvs();
  });
});

describe("site information pages", () => {
  it("says a wrong address was not found, with ways home and to help", async () => {
    stubApi(false);
    renderWithProviders(<App />, { tree: null, route: "/no-such-page" });
    expect(await screen.findByRole("heading", { level: 1, name: "We could not find that page" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to the home page" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Get help" })).toHaveAttribute("href", "/contact");
  });

  it.each([
    ["en", "About us and contact", "Contact us", /Greater Noida West/],
    ["hi", "हमारे बारे में और संपर्क", "हमसे संपर्क करें", /ग्रेटर नोएडा वेस्ट/],
  ])("gives the same working contacts on the page and in the footer (%s)", async (lang, heading, footerTitle, place) => {
    await i18n.changeLanguage(lang);
    try {
      stubApi(false);
      renderWithProviders(<App />, { tree: null, route: "/contact" });
      expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
      const main = document.querySelector("main")!;
      const footer = screen.getByRole("region", { name: footerTitle });
      for (const place_ of [main, footer]) {
        const hrefs = [...place_.querySelectorAll("a")].map((a) => a.getAttribute("href"));
        for (const href of ["mailto:support@vanshavali.app", "mailto:grievance@vanshavali.app", "https://wa.me/919560304690"]) expect(hrefs).toContain(href);
        expect(place_.querySelector("address")).toHaveTextContent(place);
        expect(place_.querySelector("address")).toHaveTextContent("905");
      }
      expect(document.getElementById("grievance")).toHaveTextContent("grievance@vanshavali.app");
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("names the operator and the grievance officer only once they are set", async () => {
    vi.stubEnv("VITE_GRIEVANCE_OFFICER_NAME", "Test Officer");
    vi.stubEnv("VITE_OPERATOR_NAME", "Test Operator");
    stubApi(false);
    renderWithProviders(<App />, { tree: null, route: "/contact" });
    expect(await screen.findByText("Test Officer")).toBeInTheDocument();
    expect(screen.getByText("Test Operator")).toBeInTheDocument();
    vi.unstubAllEnvs();
  });

  it("has terms of use", async () => {
    stubApi(false);
    renderWithProviders(<App />, { tree: null, route: "/terms" });
    expect(await screen.findByRole("heading", { level: 1, name: "Terms of use" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Respect living relatives" })).toBeInTheDocument();
  });
});
