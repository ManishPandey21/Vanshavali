import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../../App";
import i18n from "../../i18n";
import { jsonResponse, renderWithProviders } from "../../test/utils";

const me = { id: "u1", email: "asha@example.com", display_name: "Asha Rao", preferred_language: "en", created_at: "2026-01-01T00:00:00Z", mfa_enabled: true, email_verified: true, consent_state: "given", platform_capabilities: ["system.read"] };
const table = (name: string, group: string, rows: number | null, more = {}) => ({ name, group, rows, few: false, change: 0, rows_open: group === "reference", column_names: ["id"], ...more });
const tables = {
  counted_on: "2027-01-02",
  items: [
    table("app_user", "accounts", 1284, { change: 96, column_names: ["id", "email"], rows_open: true }),
    table("geo_unit", "reference", 624310),
    table("household", "family", null, { few: true, change: null }),
    table("person", "family", null, { change: null }),
  ],
};
const column = (name: string, values: string, more = {}) => ({ name, kind: "text", required: true, points_to: null, values, ...more });
const appUser = { ...tables.items[0], counted_on: "2027-01-02", lead: ["display_name", "email", "email_verified_at", "created_at"], search: [], filters: ["is_active"], columns: [column("password_hash", "hidden"), column("email", "masked"), column("display_name", "masked"), column("email_verified_at", "masked"), column("created_at", "shown", { kind: "datetime" }), column("signup_source", "shown")] };
const person = { ...tables.items[3], counted_on: "2027-01-02", lead: [], search: [], filters: [], columns: [column("tree_id", "never", { kind: "id", points_to: "tree" })] };
const row = { email: "m•••@example.org", display_name: "Meena S•••", email_verified_at: true, created_at: "2026-12-03", signup_source: "web" };
const refused = (code: string, status: number) => jsonResponse({ error: { code, message: "No", details: null } }, status);

function open(route: string, over: Record<string, () => Response> = {}) {
  const calls: string[] = [];
  const answers: [string, () => Response][] = [
    ...Object.entries(over),
    ["/auth/me", () => jsonResponse(me)],
    ["/admin/system/session", () => jsonResponse({ mfa_valid_until: "2027-01-02T12:00:00Z" })],
    ["/admin/system/tables/app_user/rows", () => jsonResponse({ items: [row], next_cursor: "b" })],
    ["/admin/system/tables/app_user", () => jsonResponse(appUser)],
    ["/admin/system/tables/person", () => jsonResponse(person)],
    ["/admin/system/tables", () => jsonResponse(tables)],
  ];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    return answers.find(([p]) => url.split("?")[0]!.endsWith(p))?.[1]() ?? jsonResponse([]);
  }));
  renderWithProviders(<App />, { tree: null, route });
  return calls;
}

afterEach(async () => {
  vi.unstubAllGlobals();
  await i18n.changeLanguage("en");
});

describe("system administration", () => {
  it("looks like a wrong address to anyone without the permission", async () => {
    open("/admin", { "/admin/system/session": () => refused("not_found", 404) });
    expect(await screen.findByRole("heading", { level: 1 })).not.toHaveTextContent(/administration|Data tables/);
    expect(screen.queryByText("View only")).not.toBeInTheDocument();
  });

  it("asks for a new sign-in and comes back to the same page", async () => {
    const calls = open("/admin/data?group=family", { "/admin/system/session": () => refused("admin_mfa_required", 403), "/auth/logout": () => jsonResponse({}) });
    await userEvent.click(await screen.findByRole("button", { name: "Sign in again" }));
    await waitFor(() => expect(calls.some((c) => c.startsWith("POST") && c.endsWith("/auth/logout"))).toBe(true));
    expect(calls.some((c) => c.includes("/admin/system/tables"))).toBe(false);
  });

  it("sends whoever has no authenticator app to their account", async () => {
    open("/admin/data", { "/admin/system/session": () => refused("admin_mfa_required", 403), "/auth/me": () => jsonResponse({ ...me, mfa_enabled: false }) });
    expect(await screen.findByRole("link", { name: "Open my account" })).toHaveAttribute("href", "/account");
  });

  it("asks again when the 12 hours end while a page is open", async () => {
    open("/admin/data/app_user", { "/admin/system/tables/app_user": () => refused("admin_mfa_required", 403) });
    expect(await screen.findByRole("heading", { name: "Confirm it is you" })).toBeInTheDocument();
  });

  it("lists every table, never writing an unknown or small count as a number", async () => {
    open("/admin");
    const line = async (name: string) => (await screen.findByRole("link", { name })).closest("tr")!;
    expect(await line("app_user")).toHaveTextContent(/People who can sign in.*Accounts.*1,284.*\+96/);
    expect(await line("geo_unit")).toHaveTextContent("6,24,310");
    expect(await line("household")).toHaveTextContent(/fewer than 10.*Not available/);
    expect(await line("person")).toHaveTextContent(/Not available.*Not available/);
    // nothing floats over the figures
    expect(screen.queryByTestId("floating-donate")).not.toBeInTheDocument();
  });

  it("finds a table by what it holds or by a column, and says when nothing matches", async () => {
    open("/admin/data");
    const box = await screen.findByRole("searchbox", { name: "Search for a table or column" });
    await userEvent.type(box, "email");
    expect(await screen.findByText("1 of 4 tables")).toBeInTheDocument();
    expect(screen.getByText("Column: email")).toBeInTheDocument();
    await userEvent.clear(box);
    await userEvent.type(box, "xyz");
    expect(await screen.findByText("No table or column matches “xyz”")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(await screen.findByText("4 of 4 tables")).toBeInTheDocument();
  });

  it("explains why a family's rows are closed, without asking the server for them", async () => {
    const calls = open("/admin/data/person?tab=rows");
    expect(await screen.findByRole("heading", { name: "These rows belong to families" })).toBeInTheDocument();
    expect(calls.some((c) => c.includes("/rows"))).toBe(false);
    await userEvent.click(screen.getByRole("tab", { name: "Columns (1)" }));
    expect(screen.getByText("Never shown")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "tree" })).toHaveAttribute("href", "/admin/data/tree");
  });

  it("shows masked rows, a filter, details and the next page", async () => {
    const calls = open("/admin/data/app_user?tab=rows");
    const grid = await screen.findByRole("table", { name: "People who can sign in" });
    expect(within(grid).getByText("m•••@example.org", { exact: false })).toHaveTextContent("(masked)");
    expect(within(grid).getByText(/3 Dec 2026/)).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Details of row 1" }));
    expect(screen.getByText("signup_source").nextSibling).toHaveTextContent("web");
    expect(screen.queryByText("password_hash")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Rows 51 to 51")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Active" }), "No");
    await waitFor(() => expect(calls.at(-1)).toContain("where=is_active%3Ano"));
    expect(calls.at(-1)).not.toContain("cursor=");
    expect(await screen.findByText("Rows 1 to 1")).toBeInTheDocument();
  });

  it("speaks Hindi", async () => {
    await i18n.changeLanguage("hi");
    localStorage.setItem("vsh.lang", "hi");
    open("/admin/data", { "/auth/me": () => jsonResponse({ ...me, preferred_language: "hi" }) });
    expect(await screen.findByRole("heading", { name: "डेटा तालिकाएँ" })).toBeInTheDocument();
    expect(await screen.findByText("साइन इन कर सकने वाले लोग")).toBeInTheDocument();
    localStorage.removeItem("vsh.lang");
  });

  it("is in the account menu only for a holder", async () => {
    open("/trees/new");
    await userEvent.click(await screen.findByRole("button", { name: "Account: Asha Rao" }));
    expect(screen.getByRole("link", { name: "System administration" })).toHaveAttribute("href", "/admin");
  });
});
