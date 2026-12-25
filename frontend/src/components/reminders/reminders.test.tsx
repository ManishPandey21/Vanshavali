import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18n from "../../i18n";
import { jsonResponse, renderWithProviders } from "../../test/utils";
import { notificationHref } from "../review/ReviewParts";
import { RemindersPage } from "../../pages/tree/RemindersPage";
import { UnsubscribePage } from "../../pages/public/UnsubscribePage";
import { AllRemindersSwitch } from "./AllRemindersSwitch";
import { FamilyLetterCard } from "./FamilyLetterCard";

const all = (on: boolean) => ({ on, dates: 12, channels: ["email"], lead_days: [0], send_hour: 8, timezone: "Asia/Kolkata" });
const digest = (enabled: boolean) => ({ enabled, weekday: 6, channels: ["email"], timezone: "Asia/Kolkata", send_hour: 8, next_at: enabled ? "2026-12-27T02:30:00Z" : null });
const bodyOf = (init?: RequestInit) => JSON.parse(String(init?.body ?? "{}"));

function server(whatsapp = false, contacts: object[] = [], prefs: object = {}) {
  const state = { on: false, letter: false };
  const mock = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    const u = String(url);
    if (u.includes("/all-reminders")) {
      if (init?.method === "PUT") state.on = bodyOf(init).on;
      return Promise.resolve(jsonResponse(all(state.on)));
    }
    if (u.includes("/digest/preview"))
      return Promise.resolve(
        jsonResponse({
          subject: "This week in Iyer Family",
          greeting: "Namaste Meera,",
          sections: [{ kind: "this_week", title: "This week", items: ["Today (Thursday, 24 December): Asha's birthday (40 years)"] }],
          question: { text: "When was Kamla born?", person_id: "p1" },
          nothing_to_say: false,
        }),
      );
    if (u.includes("/digest/unsubscribe/")) return Promise.resolve(u.endsWith("/good-token") ? jsonResponse({ tree_id: "tree-1" }) : jsonResponse({ error: { code: "not_found", message: "x" } }, 404));
    if (u.includes("/digest")) {
      if (init?.method === "PUT") state.letter = bodyOf(init).enabled;
      return Promise.resolve(jsonResponse(digest(state.letter)));
    }
    if (u.includes("/notification-channels")) return Promise.resolve(jsonResponse({ email: true, sms: false, whatsapp }));
    if (u.includes("/notification-preferences"))
      return Promise.resolve(jsonResponse({ exists: true, enabled: true, channels: ["email", "sms"], timezone: "Asia/Kolkata", send_hour: 8, default_lead_days: [0], ...prefs }));
    if (u.includes("/notification-contacts")) return Promise.resolve(jsonResponse(contacts));
    if (u.includes("/notifications")) return Promise.resolve(jsonResponse({ items: [], next_cursor: null }));
    return Promise.resolve(jsonResponse([]));
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}
const puts = (mock: ReturnType<typeof server>, path: string) => mock.mock.calls.filter(([u, i]) => String(u).includes(path) && i?.method === "PUT").map(([, i]) => bodyOf(i));

beforeEach(async () => {
  document.cookie = "vsh_csrf=csrf-token";
  await i18n.changeLanguage("en");
});
afterEach(() => vi.unstubAllGlobals());

describe("one switch for all family dates (ADR-0046 §2)", () => {
  it("is off at first, says what it does, and turns on with one press", async () => {
    const mock = server();
    renderWithProviders(<AllRemindersSwitch treeId="tree-1" compact />);
    const sw = await screen.findByRole("switch", { name: "Remind me of all family birthdays and barsi" });
    await vi.waitFor(() => expect(sw).toBeEnabled());
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(sw).toHaveAccessibleDescription(/relatives added later/);
    await userEvent.click(sw);
    expect(await screen.findByText(/It covers 12 dates today\. Sent by email at 8:00/i)).toBeInTheDocument();
    expect(sw).toHaveAttribute("aria-checked", "true");
    expect(puts(mock, "/all-reminders")[0]).toMatchObject({ on: true });
  });
});

describe("weekly family letter (ADR-0046 §1)", () => {
  it("is asked for, on a chosen day, without a channel choice when only email works", async () => {
    const mock = server();
    renderWithProviders(<FamilyLetterCard treeId="tree-1" />);
    const sw = await screen.findByRole("switch", { name: "Weekly family letter" });
    await vi.waitFor(() => expect(sw).toBeEnabled());
    await userEvent.click(sw);
    await userEvent.selectOptions(await screen.findByLabelText("Which day?"), "Monday");
    expect(puts(mock, "/digest").map((b) => [b.enabled, b.weekday, b.channels])).toEqual([
      [true, 6, ["email"]],
      [true, 0, ["email"]],
    ]);
    expect(document.body).not.toHaveTextContent(/WhatsApp|SMS/);
  });

  it("shows a sample before anyone signs up", async () => {
    const mock = server();
    renderWithProviders(<FamilyLetterCard treeId="tree-1" />);
    await userEvent.click(await screen.findByRole("button", { name: "See a sample" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/Asha's birthday/)).toBeInTheDocument();
    expect(within(dialog).getByText("When was Kamla born?")).toBeInTheDocument();
    expect(puts(mock, "/digest")).toEqual([]);
  });

  it("offers WhatsApp only where it works", async () => {
    server(true, [{ id: "c1", channel: "whatsapp", address_hint: "…10", verified: true }]);
    renderWithProviders(<FamilyLetterCard treeId="tree-1" />);
    const sw = await screen.findByRole("switch");
    await vi.waitFor(() => expect(sw).toBeEnabled());
    await userEvent.click(sw);
    expect(await screen.findByRole("checkbox", { name: "WhatsApp" })).toBeInTheDocument();
  });
});

describe("stopping the letter from the email", () => {
  it("stops it without signing in", async () => {
    const mock = server();
    renderWithProviders(<UnsubscribePage />, { route: "/unsubscribe#good-token" });
    expect(await screen.findByText(/You will not get this weekly letter/)).toBeInTheDocument();
    expect(mock.mock.calls.filter(([, i]) => i?.method === "POST")).toHaveLength(1);
    expect(screen.getByRole("link", { name: /Turn it on again/ })).toHaveAttribute("href", "/t/tree-1/reminders");
  });
  it("explains an old link in plain words", async () => {
    server();
    renderWithProviders(<UnsubscribePage />, { route: "/unsubscribe#old-token" });
    expect(await screen.findByRole("alert")).toHaveTextContent(/does not work any more/);
  });
});

describe("channels that do not work are not mentioned (ADR-0046 §4)", () => {
  it("shows no SMS or WhatsApp and drops them from a saved choice", async () => {
    const mock = server();
    renderWithProviders(<RemindersPage />, { route: "/t/tree-1/reminders" });
    const section = (await screen.findByRole("heading", { name: "How and when" })).closest("details")!;
    expect(section.open).toBe(false); // folded until it is wanted
    expect(screen.queryByText("Reminders come to you by email.")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("heading", { name: "How and when" }));
    expect(await screen.findByText("Reminders come to you by email.")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/SMS|WhatsApp|not available/);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(puts(mock, "/notification-preferences")[0]).toMatchObject({ channels: ["email"] }));
  });
});

describe("a channel needs a number before it can be chosen", () => {
  it("offers 'Add my number' instead of a tick that cannot be saved", async () => {
    const mock = server(true);
    renderWithProviders(<RemindersPage />, { route: "/t/tree-1/reminders#reminder-settings" });
    const add = await screen.findByRole("link", { name: "Add my number for WhatsApp" });
    expect(screen.queryByRole("checkbox", { name: "WhatsApp" })).not.toBeInTheDocument();
    await userEvent.click(add);
    const phone = await screen.findByRole("textbox", { name: /Phone number/ });
    await vi.waitFor(() => expect(phone).toHaveFocus());
    expect(screen.getByLabelText("Channel")).toHaveValue("whatsapp");
    // what was saved before the number was removed is not sent again
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(puts(mock, "/notification-preferences")[0]).toMatchObject({ channels: ["email"], enabled: true }));
  });

  it("says at the top when everything is paused, and starts it again", async () => {
    const mock = server(false, [], { enabled: false, channels: ["email"] });
    renderWithProviders(<RemindersPage />, { route: "/t/tree-1/reminders" });
    expect(await screen.findByText("Your reminders for this family are paused.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Start again" }));
    await vi.waitFor(() => expect(puts(mock, "/notification-preferences")[0]).toMatchObject({ enabled: true, send_hour: 8 }));
  });
});

describe("where an invitation notice leads (ADR-0046 §5)", () => {
  it("opens the invitations page, or the page of the person whose link is ending", () => {
    const n = { proposal_id: null, subject_id: null };
    expect(notificationHref("t1", { ...n, kind: "invitation_expiring" })).toBe("/t/t1/invite");
    expect(notificationHref("t1", { ...n, kind: "claim_invite_expiring", subject_id: "p9" })).toBe("/t/t1/people/p9");
  });
});
