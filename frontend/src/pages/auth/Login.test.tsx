import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import App from "../../App";
import i18n from "../../i18n";
import { jsonResponse, renderWithProviders } from "../../test/utils";
import { LoginPage } from "./AuthPages";

const user = { id: "u1", email: "a@example.com", display_name: "A", preferred_language: "en", created_at: "2026-01-01T00:00:00Z", mfa_enabled: true };

function setup(responses: Response[]) {
  const logins: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/auth/me")) return jsonResponse({ error: { code: "unauthenticated", message: "Authentication required" } }, 401);
      if (url.endsWith("/auth/login")) {
        logins.push(JSON.parse(String(init?.body)));
        return responses.shift()!;
      }
      return jsonResponse([]);
    }),
  );
  renderWithProviders(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<p>Home page</p>} />
    </Routes>,
    { tree: null, route: "/login" },
  );
  return logins;
}

describe("login with two-step verification", () => {
  it("asks for the code on mfa_required and resends the login with mfa_code", async () => {
    const logins = setup([
      jsonResponse({ error: { code: "mfa_required", message: "Enter the 6-digit code" } }, 401),
      jsonResponse(user),
    ]);
    await userEvent.type(await screen.findByLabelText(/^Email/), "a@example.com");
    await userEvent.type(screen.getByLabelText(/^Password/), "correct-horse-battery");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    const code = await screen.findByLabelText(/^Authentication code/);
    expect(screen.getByRole("heading", { name: "Two-step verification" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument(); // mfa_required is a step, not an error
    await userEvent.type(code, "123 456");
    await userEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    expect(await screen.findByText("Home page")).toBeInTheDocument();
    expect(logins).toEqual([
      { email: "a@example.com", password: "correct-horse-battery" },
      { email: "a@example.com", password: "correct-horse-battery", mfa_code: "123456" },
    ]);
  });

  it("shows a clear error for mfa_invalid and stays on the code step", async () => {
    setup([
      jsonResponse({ error: { code: "mfa_required", message: "Enter the code" } }, 401),
      jsonResponse({ error: { code: "mfa_invalid", message: "Invalid authentication code" } }, 401),
    ]);
    await userEvent.type(await screen.findByLabelText(/^Email/), "a@example.com");
    await userEvent.type(screen.getByLabelText(/^Password/), "correct-horse-battery");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await userEvent.type(await screen.findByLabelText(/^Authentication code/), "000000");
    await userEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That code isn't valid");
    expect(screen.getByLabelText(/^Authentication code/)).toBeInTheDocument();
  });

  it("keeps the verify button disabled until at least 6 digits are entered", async () => {
    setup([jsonResponse({ error: { code: "mfa_required", message: "Enter the code" } }, 401)]);
    await userEvent.type(await screen.findByLabelText(/^Email/), "a@example.com");
    await userEvent.type(screen.getByLabelText(/^Password/), "pw-pw-pw-pw-pw");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await userEvent.type(await screen.findByLabelText(/^Authentication code/), "123");
    await waitFor(() => expect(screen.getByRole("button", { name: "Verify and sign in" })).toBeDisabled());
  });
});

describe("what happens when signing in fails (UX audit items 8 and 57)", () => {
  it("names a missing or odd field at the field, focuses it, and does not ask the server", async () => {
    const logins = setup([]);
    const email = await screen.findByLabelText(/^Email/);
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(email).toHaveAccessibleDescription(/Please type your email address/);
    expect(screen.getByLabelText(/^Password/)).toHaveAccessibleDescription(/Please type your password/);
    await waitFor(() => expect(email).toHaveFocus());
    await userEvent.type(email, "asha@");
    await userEvent.type(screen.getByLabelText(/^Password/), "some-password{Enter}");
    expect(email).toHaveAccessibleDescription(/does not look like an email address/);
    await waitFor(() => expect(email).toHaveFocus());
    expect(logins).toEqual([]);
  });

  it("puts a wrong password back under the cursor, and any other refusal on its message", async () => {
    setup([
      jsonResponse({ error: { code: "invalid_credentials", message: "Invalid email or password" } }, 401),
      jsonResponse({ error: { code: "rate_limited", message: "Too many attempts" } }, 429),
    ]);
    await userEvent.type(await screen.findByLabelText(/^Email/), "a@example.com");
    const password = screen.getByLabelText(/^Password/);
    await userEvent.type(password, "wrong-password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    const alert = await screen.findByRole("alert");
    await waitFor(() => expect(password).toHaveFocus());
    expect(alert).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(document.activeElement).toContainElement(screen.getByRole("alert")));
    expect(document.activeElement).not.toBe(document.body);
  });
});

describe("the language chosen on this device (UX audit item 18)", () => {
  const run = async (chosen: string | null, account: string) => {
    if (chosen) window.localStorage.setItem("vsh_lang", chosen);
    let signedIn = false;
    let language = account;
    const saved: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const me = () => jsonResponse({ ...user, preferred_language: language });
        if (url.endsWith("/auth/me") && init?.method === "PATCH") {
          const body = JSON.parse(String(init.body)) as { preferred_language: string };
          saved.push(body);
          language = body.preferred_language;
          return me();
        }
        if (url.endsWith("/auth/me")) return signedIn ? me() : jsonResponse({ error: { code: "unauthenticated", message: "x" } }, 401);
        if (url.endsWith("/auth/login")) {
          signedIn = true;
          return me();
        }
        return jsonResponse([]);
      }),
    );
    await i18n.changeLanguage(chosen ?? "en");
    renderWithProviders(<App />, { tree: null, route: "/login" });
    await userEvent.type(await screen.findByLabelText(/^(Email|ईमेल)/), "a@example.com");
    await userEvent.type(screen.getByLabelText(/^(Password|पासवर्ड)/, { selector: "input" }), "correct-horse-battery{Enter}");
    await waitFor(() => expect(signedIn).toBe(true));
    return saved;
  };
  afterEach(async () => {
    window.localStorage.clear();
    await i18n.changeLanguage("en");
  });

  it("stays after sign-in and is saved to the account", async () => {
    const saved = await run("hi", "en");
    await waitFor(() => expect(saved).toEqual([{ preferred_language: "hi" }]));
    expect(i18n.language).toBe("hi");
  });

  it("is taken from the account where nobody has chosen one", async () => {
    const saved = await run(null, "hi");
    await waitFor(() => expect(i18n.language).toBe("hi"));
    expect(saved).toEqual([]);
  });
});
