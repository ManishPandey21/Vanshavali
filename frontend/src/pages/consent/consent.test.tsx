import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../../App";
import en from "../../i18n/locales/en.json";
import { GuardianCard } from "../../components/consent/GuardianConsent";
import { jsonResponse, makeTree, renderWithProviders } from "../../test/utils";
import { FamilyPermissionsPage } from "../tree/FamilyPermissionsPage";

const C = en.consentPage;
const P = en.permissions;
const purposes = ["contact", "birth_details", "community", "photo", "messages"];
const notice = {
  version: "v9",
  language: "en",
  title: "Consent to Personal Data Processing",
  paragraphs: ["I voluntarily consent.", "Contact grievance@vanshavali.app."],
  accept_label: "I have read and understood.",
  options: purposes.map((p) => ({ purpose: p, title: `Allow ${p}`, text: `What ${p} means` })),
};
const row = (over: object) => ({ id: "h1", purpose: "core", notice_version: "v9", language: "en", wording: "The words I accepted", method: "notice", granted_at: "2026-12-26T10:00:00Z", withdrawn_at: null, superseded_at: null, ...over });
const mine = (over: object = {}) => ({ state: "given", allowed: ["photo"], history: [row({})], tree_statements: [], children: [], ...over });

function stub(state: string, routes: Record<string, (body: Record<string, unknown>) => unknown> = {}) {
  const me = { id: "u1", email: "a@example.com", display_name: "Asha Iyer", preferred_language: "en", mfa_enabled: false, consent_state: state };
  const calls: { method: string; path: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = url.replace("/api/v1", "").split("?")[0]!;
      const method = init?.method ?? "GET";
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      calls.push({ method, path, body });
      const own = routes[`${method} ${path}`];
      if (own) return jsonResponse(own(body));
      if (path === "/auth/me") return jsonResponse(me);
      if (path === "/consent-notice") return jsonResponse(notice);
      if (path === "/me/consents") return jsonResponse(mine());
      return jsonResponse([]);
    }),
  );
  return { me, sent: (method: string) => calls.filter((c) => c.method === method) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});

describe("the personal-data notice", () => {
  it("stands before the trees, ticks nothing itself and sends exactly what was ticked", async () => {
    const s = stub("required", { "POST /me/consents": () => ((s.me.consent_state = "given"), mine()) });
    renderWithProviders(<App />, { tree: null, route: "/" });
    expect(await screen.findByRole("heading", { level: 1, name: notice.title })).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(6);
    for (const box of screen.getAllByRole("checkbox")) expect(box).not.toBeChecked();
    expect(screen.getByRole("link", { name: "grievance@vanshavali.app" })).toHaveAttribute("href", "mailto:grievance@vanshavali.app");
    expect(screen.queryByRole("button", { name: C.later })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("checkbox", { name: /Allow photo/ }));
    await userEvent.click(screen.getByRole("button", { name: C.confirm }));
    expect(s.sent("POST")).toHaveLength(0);
    const accept = screen.getByRole("checkbox", { name: notice.accept_label });
    expect(accept).toHaveAccessibleDescription(C.tick);
    await waitFor(() => expect(accept).toHaveFocus());

    await userEvent.click(accept);
    await userEvent.click(screen.getByRole("button", { name: C.confirm }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: notice.title })).not.toBeInTheDocument());
    expect(s.sent("POST")[0]!.body).toEqual({ version: "v9", language: "en", accept: true, purposes: ["photo"] });
  });

  it("can be put off by an existing member, and is asked again in a new tab", async () => {
    stub("due");
    const first = renderWithProviders(<App />, { tree: null, route: "/" });
    await userEvent.click(await screen.findByRole("button", { name: C.later }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: notice.title })).not.toBeInTheDocument());
    first.unmount();
    window.sessionStorage.clear();
    renderWithProviders(<App />, { tree: null, route: "/" });
    expect(await screen.findByText(C.lead.due)).toBeInTheDocument();
  });

  it("is not shown again to someone who confirmed", async () => {
    stub("given");
    renderWithProviders(<App />, { tree: null, route: "/" });
    expect(await screen.findByRole("heading", { level: 1, name: en.trees.title })).toBeInTheDocument();
  });
});

describe("my permissions", () => {
  const open = async () => {
    renderWithProviders(<App />, { tree: null, route: "/account" });
    return within(await screen.findByRole("region", { name: P.title }));
  };

  it("shows each permission as a switch and changes one with the wording it shows", async () => {
    const s = stub("given", { "PUT /me/consents/contact": () => mine({ allowed: ["photo", "contact"] }) });
    const box = await open();
    expect(await box.findByRole("switch", { name: "Allow photo" })).toBeChecked();
    await userEvent.click(box.getByRole("switch", { name: "Allow contact" }));
    await waitFor(() => expect(box.getByRole("switch", { name: "Allow contact" })).toBeChecked());
    expect(s.sent("PUT")[0]!.body).toEqual({ version: "v9", language: "en", allow: true });
  });

  it("withdraws everything after one confirmation", async () => {
    const s = stub("given", { "POST /me/consents/withdraw": () => mine({ state: "withdrawn", allowed: [], history: [row({ withdrawn_at: "2026-12-26T11:00:00Z" })] }) });
    const box = await open();
    await userEvent.click(await box.findByRole("button", { name: P.withdraw.button }));
    const dialog = screen.getByRole("dialog", { name: P.withdraw.confirmTitle });
    expect(dialog).toHaveTextContent(P.withdraw.body);
    expect(s.sent("POST")).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole("button", { name: P.withdraw.button }));
    expect(await box.findByRole("link", { name: P.readConfirm })).toHaveAttribute("href", "/consent");
    expect(box.queryByRole("switch")).not.toBeInTheDocument();
    expect(box.queryByRole("button", { name: P.withdraw.button })).not.toBeInTheDocument();
  });

  it("stays open to someone who has not confirmed, with the way to refuse", async () => {
    stub("required", { "GET /me/consents": () => mine({ state: "required", allowed: [], history: [] }) });
    const box = await open();
    expect(await box.findByText(P.notGiven)).toBeInTheDocument();
    expect(box.getByRole("button", { name: P.refuse.button })).toBeInTheDocument();
  });

  it("takes back a consent for a child", async () => {
    const child = { id: "c1", tree_id: "t1", tree_name: "Iyer parivar", child_name: "Anaya", granted_at: "2026-12-26T10:00:00Z", withdrawn_at: null };
    const s = stub("given", { "GET /me/consents": () => mine({ children: [child] }) });
    const box = await open();
    await userEvent.click(await box.findByRole("button", { name: "Take back: Anaya" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: P.takeBack }));
    await waitFor(() => expect(s.sent("POST").map((c) => c.path)).toEqual(["/me/child-consents/t1/c1/withdraw"]));
  });
});

describe("a child's profile", () => {
  const url = "GET /trees/tree-1/people/p1/guardian-consent";
  const card = () => renderWithProviders(<GuardianCard treeId="tree-1" personId="p1" name="Anaya" />);

  it("says that a parent's consent is missing, and sends the parent's own answer", async () => {
    const s = stub("given", {
      [url]: () => ({ state: "missing", recorded_parent: true, may_ask: true }),
      "GET /consent-statements/guardian": () => ({ kind: "guardian", version: "g1", language: "en", text: "I am the parent" }),
      "POST /trees/tree-1/people/p1/guardian-consent": () => ({ status: "given" }),
    });
    card();
    await userEvent.click(await screen.findByRole("button", { name: en.guardian.iAm }));
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.click(await dialog.findByRole("checkbox", { name: "I am the parent" }));
    await userEvent.click(dialog.getByRole("button", { name: en.guardian.agree }));
    expect(s.sent("POST")).toHaveLength(0); // the age is still open
    await userEvent.click(dialog.getByRole("checkbox", { name: new RegExp(en.claimLink.adult) }));
    await userEvent.click(dialog.getByRole("button", { name: en.guardian.agree }));
    await waitFor(() => expect(s.sent("POST")[0]!.body).toEqual({ version: "g1", language: "en", confirm_guardian: true, confirm_adult: true }));
  });

  it("shows nothing to a member who can neither ask nor answer", async () => {
    const s = stub("given", { [url]: () => ({ state: "missing", recorded_parent: false, may_ask: false }) });
    const { container } = card();
    await waitFor(() => expect(s.sent("GET").length).toBeGreaterThan(0));
    expect(container).toBeEmptyDOMElement();
  });
});

describe("family permissions", () => {
  it("lists children first and offers the parent's link without naming the child in the message", async () => {
    stub("given", {
      "GET /trees/tree-1/family-permissions": () => [
        { person_id: "a", name: "Gopal", is_child: false, state: "own" },
        { person_id: "b", name: "Anaya", is_child: true, state: "missing" },
      ],
      "POST /trees/tree-1/people/b/guardian-links": () => ({ id: "l", url: "https://x.example/guardian#tok", expires_at: "2027-01-01T00:00:00Z" }),
    });
    renderWithProviders(<FamilyPermissionsPage />, { tree: makeTree() });
    await userEvent.click(await screen.findByRole("button", { name: "Ask the parent of Anaya" }));
    const href = decodeURIComponent((await screen.findByRole("link", { name: /WhatsApp/ })).getAttribute("href")!);
    expect(href).toContain("/guardian#tok");
    expect(href).not.toContain("Anaya");
    const names = screen.getAllByRole("listitem").map((l) => l.textContent);
    expect(names[0]).toContain("Anaya");
    expect(names[1]).toContain(en.familyPermissions.state.own);
  });
});
