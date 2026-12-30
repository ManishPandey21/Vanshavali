import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../../App";
import en from "../../i18n/locales/en.json";
import { jsonResponse, renderWithProviders } from "../../test/utils";

const T = en.phoneAuth;
const user = { id: "u1", email: null, phone_hint: "+91******3210", phone_recheck: false, display_name: "Kamla Devi", preferred_language: "en", created_at: "2026-01-01T00:00:00Z", mfa_enabled: false };
const fail = (status: number, code: string, details: unknown = null) => jsonResponse({ error: { code, message: `server: ${code}`, details } }, status);
const signedOut = () => fail(401, "unauthenticated");
const sent = (challenge = "challenge-1", wait = 60) => jsonResponse({ challenge, phone_hint: "+91******3210", expires_in_seconds: 600, resend_after_seconds: wait }, 202);

type Handler = (body: Record<string, unknown>) => Response;

function stub(routes: Record<string, Handler>) {
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      calls.push({ path: url.replace("/api/v1", ""), body });
      for (const [suffix, h] of Object.entries(routes)) if (url.endsWith(suffix)) return h(body);
      return jsonResponse([]);
    }),
  );
  return { calls, to: (path: string) => calls.filter((c) => c.path === path).map((c) => c.body) };
}

const on = () => jsonResponse({ google: false, phone: true });

async function reachCode() {
  await userEvent.click(await screen.findByRole("button", { name: T.open }));
  await userEvent.type(screen.getByRole("textbox", { name: /Mobile number/ }), "+919876543210");
  await userEvent.click(screen.getByRole("button", { name: T.sendCode }));
  await userEvent.type(await screen.findByLabelText(/6-digit code/), "123456");
}
const next = (name: string = T.continue) => userEvent.click(screen.getByRole("button", { name }));

afterEach(() => vi.unstubAllGlobals());

describe("PhoneSignIn", () => {
  it("says first that only Indian numbers work, and finds a foreign one before asking the server", async () => {
    const api = stub({ "/auth/me": signedOut, "/auth/providers": on, "/auth/phone/start": () => fail(422, "phone_invalid") });
    renderWithProviders(<App />, { tree: null, route: "/login" });
    await userEvent.click(await screen.findByRole("button", { name: T.open }));
    expect(screen.getByText(en.join.phone.indiaOnly)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: T.useEmail })).toBeInTheDocument();
    const field = screen.getByRole("textbox", { name: /Mobile number/ });
    await userEvent.type(field, "+44 7700 900123");
    await userEvent.click(screen.getByRole("button", { name: T.sendCode }));
    expect(screen.getByText(en.join.err.phoneAbroad)).toBeInTheDocument();
    await waitFor(() => expect(field).toHaveFocus());
    expect(api.to("/auth/phone/start")).toHaveLength(0);
    // a number only the server can refuse: its message is said and the number takes focus again
    await userEvent.clear(field);
    await userEvent.type(field, "98765 43210");
    await userEvent.click(screen.getByRole("button", { name: T.sendCode }));
    expect(await screen.findByText(T.err.phone_invalid)).toBeInTheDocument();
    await waitFor(() => expect(field).toHaveFocus());
  });

  it("shows nothing when the server cannot send codes", async () => {
    const { calls } = stub({ "/auth/me": signedOut, "/auth/providers": () => jsonResponse({ google: false, phone: false }) });
    renderWithProviders(<App />, { tree: null, route: "/login" });
    await screen.findByRole("heading", { name: "Welcome back" });
    await waitFor(() => expect(calls.some((c) => c.path === "/auth/providers")).toBe(true));
    expect(screen.queryByRole("button", { name: T.open })).not.toBeInTheDocument();
  });

  it("asks a newcomer's name with the same code, and puts the email form away meanwhile", async () => {
    const api = stub({
      "/auth/me": signedOut,
      "/auth/providers": on,
      "/auth/phone/start": () => sent(),
      "/auth/phone/verify": (b) => (b.display_name ? jsonResponse(user) : fail(409, "phone_name_required")),
    });
    renderWithProviders(<App />, { tree: null, route: "/login" });
    await screen.findByRole("heading", { name: "Welcome back" });
    await reachCode();
    expect(screen.queryByRole("button", { name: "Sign in" })).not.toBeInTheDocument();
    // the country code is shown beside the field, not kept in it; the full number is read back
    expect(api.to("/auth/phone/start")).toEqual([{ phone: "9876543210", language: "en" }]);
    expect(screen.getByText(/\+91 98765 43210/)).toBeInTheDocument();
    const field = screen.getByLabelText(/6-digit code/);
    expect(field).toHaveAttribute("autocomplete", "one-time-code");
    expect(field).toHaveAttribute("inputmode", "numeric");
    await next();
    await userEvent.type(await screen.findByLabelText(/Your name/), "Kamla Devi");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await next(T.createAccount);
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Welcome back" })).not.toBeInTheDocument());
    expect(api.to("/auth/phone/verify")[1]).toEqual({ challenge: "challenge-1", code: "123456", language: "en", display_name: "Kamla Devi" });
  });

  it("asks the name first when registering", async () => {
    const api = stub({ "/auth/me": signedOut, "/auth/providers": on, "/auth/phone/start": () => sent(), "/auth/phone/verify": () => jsonResponse(user) });
    renderWithProviders(<App />, { tree: null, route: "/register" });
    await userEvent.click(await screen.findByRole("button", { name: T.open }));
    const form = screen.getByRole("region", { name: T.registerTitle });
    await userEvent.type(within(form).getByLabelText(/Mobile number/, { selector: "input" }), "9876543210");
    await userEvent.click(within(form).getByRole("button", { name: T.sendCode }));
    expect(within(form).getByText(en.join.err.nameMissing)).toBeInTheDocument();
    await waitFor(() => expect(within(form).getByLabelText(/Your name/)).toHaveFocus());
    expect(api.to("/auth/phone/start")).toHaveLength(0);
    await userEvent.type(within(form).getByLabelText(/Your name/), "Kamla Devi");
    await userEvent.click(within(form).getByRole("button", { name: T.sendCode }));
    await userEvent.type(await screen.findByLabelText(/6-digit code/), "123456");
    await next();
    await waitFor(() => expect(api.to("/auth/phone/verify")).toHaveLength(1));
    expect(api.to("/auth/phone/verify")[0].display_name).toBe("Kamla Devi");
  });

  it("asks for the authenticator code when two-step verification is on", async () => {
    const api = stub({
      "/auth/me": signedOut,
      "/auth/providers": on,
      "/auth/phone/start": () => sent(),
      "/auth/phone/verify": (b) => (b.mfa_code ? fail(401, "mfa_invalid", { attempts_left: 4 }) : fail(401, "mfa_required")),
    });
    renderWithProviders(<App />, { tree: null, route: "/login" });
    await reachCode();
    await next();
    await userEvent.type(await screen.findByLabelText(/authenticator app/), "654321");
    await next();
    expect(await screen.findByRole("alert")).toHaveTextContent(T.err.mfa_invalid);
    expect(api.to("/auth/phone/verify")[1]).toMatchObject({ code: "123456", mfa_code: "654321" });
  });

  it("does not open an email account with a number unused for months, but lets its new owner start fresh", async () => {
    const api = stub({
      "/auth/me": signedOut,
      "/auth/providers": on,
      "/auth/phone/start": () => sent(),
      "/auth/phone/verify": (b) => (b.new_owner ? jsonResponse(user) : fail(409, "phone_recheck_required", { has_email: true })),
    });
    renderWithProviders(<App />, { tree: null, route: "/login" });
    await reachCode();
    await next();
    expect(await screen.findByRole("alert")).toHaveTextContent(/sign in with your email/);
    await userEvent.click(screen.getByRole("button", { name: T.recheck.notMine }));
    await userEvent.type(screen.getByLabelText(/Your name/), "New Owner");
    await next(T.createAccount);
    await waitFor(() => expect(api.to("/auth/phone/verify")).toHaveLength(2));
    expect(api.to("/auth/phone/verify")[1]).toMatchObject({ new_owner: true, display_name: "New Owner" });
  });

  it("asks a returning phone-only member for the name on the account", async () => {
    const api = stub({
      "/auth/me": signedOut,
      "/auth/providers": on,
      "/auth/phone/start": () => sent(),
      "/auth/phone/verify": (b) => (b.account_name ? fail(400, "account_name_wrong", { attempts_left: 4 }) : fail(409, "phone_recheck_required", { has_email: false })),
    });
    renderWithProviders(<App />, { tree: null, route: "/login" });
    await reachCode();
    await next();
    await userEvent.type(await screen.findByLabelText(/Name on the account/), "Kamla");
    await next();
    expect(await screen.findByRole("alert")).toHaveTextContent(T.err.account_name_wrong);
    expect(api.to("/auth/phone/verify")[1]).toMatchObject({ account_name: "Kamla" });
  });

  it("explains a wrong code and offers a new one after the wait", async () => {
    let n = 0;
    stub({ "/auth/me": signedOut, "/auth/providers": on, "/auth/phone/start": () => sent(`challenge-${(n += 1)}`, n === 1 ? 1 : 60), "/auth/phone/verify": () => fail(400, "phone_code_invalid", { attempts_left: 4 }) });
    renderWithProviders(<App />, { tree: null, route: "/login" });
    await reachCode();
    await next();
    expect(await screen.findByRole("alert")).toHaveTextContent(T.err.phone_code_invalid);
    await userEvent.click(await screen.findByRole("button", { name: T.resend }, { timeout: 3000 }));
    expect(await screen.findByText(/new code in (60|59) seconds/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/6-digit code/)).toHaveValue("");
  });
});

describe("account page", () => {
  it("lets a phone-only member change the number with a code to the current one, and hides the password", async () => {
    const api = stub({
      "/auth/me": () => jsonResponse(user),
      "/me/consents": () => jsonResponse({ state: "given", allowed: [], history: [], tree_statements: [], children: [] }),
      "/consent-notice?lang=en": () => jsonResponse({ version: "v1", language: "en", title: "", paragraphs: [], accept_label: "", options: [] }),
      "/auth/providers": on,
      "/auth/phone/confirm-code": () => sent("proof-1"),
      "/auth/phone/link": () => sent("link-1"),
      "/auth/phone/link/verify": () => jsonResponse({ ...user, phone_hint: "+91******6789" }),
    });
    renderWithProviders(<App />, { tree: null, route: "/account" });
    const box = await screen.findByRole("region", { name: T.account.title });
    expect(screen.queryByRole("heading", { name: "Change password" })).not.toBeInTheDocument();
    expect(within(box).queryByRole("button", { name: T.account.remove })).not.toBeInTheDocument();
    await userEvent.click(await within(box).findByRole("button", { name: T.account.change }));
    await userEvent.type(within(box).getByRole("textbox", { name: /New mobile number/ }), "9123456789");
    expect(within(box).getByRole("button", { name: T.sendCode })).toBeDisabled();
    await userEvent.click(within(box).getByRole("button", { name: T.proof.send }));
    await userEvent.type(await within(box).findByLabelText(/current number/), "111111");
    await userEvent.click(within(box).getByRole("button", { name: T.sendCode }));
    await userEvent.type(await within(box).findByLabelText(/6-digit code/), "222222");
    await userEvent.click(within(box).getByRole("button", { name: T.account.save }));
    expect(await within(box).findByText(T.account.saved)).toBeInTheDocument();
    expect(within(box).getByText(/6789/)).toBeInTheDocument();
    expect(api.to("/auth/phone/link")).toEqual([{ phone: "9123456789", phone_challenge: "proof-1", phone_code: "111111" }]);
    expect(api.to("/auth/phone/link/verify")).toEqual([{ challenge: "link-1", code: "222222" }]);
  });
});
