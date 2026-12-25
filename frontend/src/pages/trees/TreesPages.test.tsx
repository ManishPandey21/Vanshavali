import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { jsonResponse, makeTree, renderWithProviders } from "../../test/utils";
import { AcceptInvitePage, TreesListPage } from "./TreesPages";

const waiting = (invited_by: string | null) => [{ invited_by, requested_at: "2026-12-24T05:00:00Z" }];

function serve(answers: Record<string, () => Response>) {
  const f = vi.fn((input: RequestInfo | URL, _init?: RequestInit) => {
    const hit = Object.entries(answers).find(([end]) => String(input).endsWith(end));
    if (!hit) throw new Error(`unexpected ${String(input)}`);
    return Promise.resolve(hit[1]());
  });
  vi.stubGlobal("fetch", f);
  return f;
}

describe("TreesListPage while a request waits (UX audit item 4)", () => {
  it("says who is asked and offers a WhatsApp reminder that names nobody", async () => {
    serve({ "/trees": () => jsonResponse([]), "/me/waiting-requests": () => jsonResponse(waiting("Kamala Iyer")) });
    renderWithProviders(<TreesListPage />, { tree: null });
    expect(await screen.findByRole("heading", { name: "Waiting for Kamala Iyer to approve you" })).toBeInTheDocument();
    // no invitation to start a competing tree beside it
    expect(screen.queryByText("No family trees yet")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "New family tree" })).not.toBeInTheDocument();
    const href = screen.getByRole("link", { name: /Remind them on WhatsApp/ }).getAttribute("href")!;
    expect(href.startsWith("https://wa.me/?text=")).toBe(true);
    const text = decodeURIComponent(href);
    expect(text).toContain("Please approve my request");
    expect(text).not.toMatch(/Kamala|Iyer/);
  });

  it("stays general when the inviter's name is not known", async () => {
    serve({ "/trees": () => jsonResponse([]), "/me/waiting-requests": () => jsonResponse(waiting(null)) });
    renderWithProviders(<TreesListPage />, { tree: null });
    expect(await screen.findByRole("heading", { name: "Waiting for your family to approve you" })).toBeInTheDocument();
  });

  it("shows no card, and says nothing about a refusal, when nothing waits", async () => {
    serve({ "/trees": () => jsonResponse([makeTree()]), "/me/waiting-requests": () => jsonResponse([]) });
    renderWithProviders(<TreesListPage />, { tree: null });
    expect(await screen.findByRole("heading", { name: "Test tree" })).toBeInTheDocument();
    expect(screen.queryByText(/Waiting for|refused|rejected/i)).not.toBeInTheDocument();
  });
});

describe("AcceptInvitePage, signed out (UX audit items 5 and 26)", () => {
  const TOKEN = "AbCdEfGhIjKlMnOpQrSt";
  const open = (check: () => Response) => {
    const f = serve({ "/auth/me": () => jsonResponse({ error: { code: "unauthenticated", message: "x" } }, 401), "/invite-links/check": check });
    renderWithProviders(
      <Routes>
        <Route path="/invite/:token" element={<AcceptInvitePage />} />
      </Routes>,
      { tree: null, route: `/invite/${TOKEN}` },
    );
    return f;
  };

  it("explains the invitation, with an account first, before asking to sign in", async () => {
    const f = open(() => jsonResponse({ state: "valid" }));
    expect(await screen.findByRole("heading", { name: "You have been invited to a family tree" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create account" })).toHaveAttribute("href", `/register?next=${encodeURIComponent(`/invite/${TOKEN}`)}`);
    expect(screen.getByRole("link", { name: "I already have an account" })).toHaveAttribute("href", `/login?next=${encodeURIComponent(`/invite/${TOKEN}`)}`);
    // the names are asked for only once someone is signed in
    expect(f.mock.calls.some(([u]) => String(u).includes(`/invitations/${TOKEN}`))).toBe(false);
  });

  it("says that a link has expired instead of asking for an account", async () => {
    open(() => jsonResponse({ state: "expired" }));
    expect(await screen.findByText(/This invitation has expired/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Create account" })).not.toBeInTheDocument();
  });

  it("says that a damaged link does not work", async () => {
    open(() => jsonResponse({ error: { code: "validation_error", message: "x" } }, 422));
    expect(await screen.findByRole("heading", { name: "This invitation no longer works" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Create account" })).not.toBeInTheDocument();
  });

  it("lets the visitor go on when the check itself fails", async () => {
    open(() => jsonResponse({ error: { code: "rate_limited", message: "x" } }, 429));
    await waitFor(() => expect(screen.getByRole("link", { name: "Create account" })).toBeInTheDocument());
  });
});
