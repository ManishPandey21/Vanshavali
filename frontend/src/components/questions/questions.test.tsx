import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import en from "../../i18n/locales/en.json";
import i18n from "../../i18n";
import type { PersonSummary, QuestionOut, QuestionSuggestion } from "../../api/types";
import { AnswerPage } from "../../pages/public/AnswerPage";
import { jsonResponse, makeTree, renderWithProviders } from "../../test/utils";
import { AskRelativeDialog } from "./AskRelativeDialog";
import { QuestionInbox } from "./QuestionInbox";
import { SuggestedQuestion } from "./SuggestedQuestion";
import { QUESTION_KINDS, firstName, kinPhrase, kinWord } from "./wording";

const TOKEN = "t".repeat(65);
const URL_ = `https://x.test/answer#${TOKEN}`;
const person = (id: string, display_name: string, profile_status = "living") => ({ id, display_name, profile_status }) as PersonSummary;
const rel = (term: string, transliteration: string) => ({ found: true, chain: ["father"], label: "father", terms: [{ lang: "hi", term, transliteration }] }) as unknown as QuestionSuggestion["relationship"];

let calls: { url: string; method: string; body: Record<string, unknown> | null }[] = [];
function serve(routes: Record<string, unknown>) {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ url, method, body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null });
      const hit = Object.entries(routes).find(([k]) => `${method} ${url}`.includes(k));
      if (!hit) return Promise.resolve(jsonResponse({ error: { code: "unauthenticated", message: "no" } }, 401));
      return Promise.resolve(hit[1] instanceof Response ? hit[1].clone() : jsonResponse(hit[1]));
    }),
  );
}
const sentTo = (path: string) => calls.find((c) => c.url.includes(path) && c.method === "POST")?.body;

beforeEach(async () => {
  localStorage.clear();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  await i18n.changeLanguage("en");
});
afterEach(() => vi.unstubAllGlobals());

const question = (over: Partial<QuestionOut> = {}): QuestionOut =>
  ({
    id: "q1",
    person: person("p1", "Raghunath Iyer", "deceased"),
    kind: "birth_date",
    custom_text: null,
    subject_label: "Dada",
    about_recipient: false,
    recipient_label: "Papa",
    language: "en",
    asked_by_id: "u1",
    asked_by_name: "Asha",
    created_at: "2026-12-01T00:00:00Z",
    expires_at: "2026-12-15T00:00:00Z",
    state: "answered",
    dont_know: false,
    answer_text: null,
    answer_date: { precision: "circa", year: 1932 },
    answer_withheld: false,
    answered_by_name: "Suresh",
    answered_at: "2026-12-02T00:00:00Z",
    decided_at: null,
    outcome: null,
    proposal_id: null,
    can_decide: true,
    ...over,
  }) as QuestionOut;

describe("wording", () => {
  it("has words for every kind of question", () => {
    for (const k of QUESTION_KINDS) {
      expect(en.askRelative.kind).toHaveProperty(k);
      if (k !== "free_text") {
        expect(en.askRelative.question).toHaveProperty(k);
        expect(en.askRelative.questionYou).toHaveProperty(k);
      }
    }
  });
  it("offers a first name and the family's word, never a full name", () => {
    expect(firstName("Smt. Kamla Iyer")).toBe("Kamla");
    expect(kinWord(rel("दादा", "dada"), "hi")).toBe("दादा");
    expect(kinWord(rel("दादा", "dada"), "en")).toBe("Dada");
    // English says "your father"; the word a family chose for itself is kept (audit polish)
    expect(kinPhrase(rel("पिता", "pita"), "en")).toBe("your father");
    expect(kinPhrase(rel("पिता", "pita"), "en", "my")).toBe("my father");
    expect(kinPhrase(rel("पिता", "pita"), "hi")).toBe("पिता");
    const own = { ...rel("बाबूजी", "babuji")!, terms: [{ lang: "hi", term: "बाबूजी", transliteration: "babuji", family_word: true }] } as unknown as QuestionSuggestion["relationship"];
    expect(kinPhrase(own, "en")).toBe("Babuji");
    expect(kinWord({ found: true, chain: ["father", "brother", "son"], label: "cousin", terms: [] } as unknown as QuestionSuggestion["relationship"], "en")).toBeNull();
  });
});

describe("AskRelativeDialog", () => {
  it("makes a message with the question and link, ready for WhatsApp", async () => {
    serve({ "POST /api/v1/trees/tree-1/questions": { ...question({ state: "open" }), url: URL_, token: TOKEN } });
    renderWithProviders(<AskRelativeDialog open onClose={() => undefined} person={person("p1", "Kamla Iyer")} kind="birth_date" relationship={{ ...rel("बुआ", "bua")!, label: "aunt" }} recipientLabel="Papa" />);
    expect(screen.getByLabelText(/What should we call/)).toHaveValue("my aunt");
    expect(screen.queryByRole("button", { name: "Kamla Iyer" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Kamla" }));
    expect(screen.getByText("When was Kamla born?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Make the message" }));
    const link = await screen.findByRole("link", { name: /Ask on WhatsApp/ });
    expect(sentTo("/questions")).toMatchObject({ person_id: "p1", kind: "birth_date", subject_label: "Kamla", about_recipient: false, recipient_label: "Papa", language: "en" });
    const message = () => decodeURIComponent(screen.getByRole("link", { name: /Ask on WhatsApp/ }).getAttribute("href")!.replace("https://wa.me/?text=", ""));
    expect(link.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(message()).toContain("Namaste Papa");
    // the link survives an edit that drops it
    fireEvent.change(screen.getByLabelText(/Message/), { target: { value: "Papa, please help" } });
    expect(message()).toBe(`Papa, please help\n${URL_}`);
  });

  it("needs a question and a name, and names nobody when asking the person themselves", async () => {
    serve({ "POST /api/v1/trees/tree-1/questions": { ...question({ state: "open" }), url: URL_, token: TOKEN } });
    renderWithProviders(<AskRelativeDialog open onClose={() => undefined} person={person("p1", "Kamla Iyer")} />);
    fireEvent.change(screen.getByLabelText("What would you like to ask?"), { target: { value: "free_text" } });
    fireEvent.change(screen.getByLabelText(/What should we call/), { target: { value: " " } });
    fireEvent.click(screen.getByRole("button", { name: "Make the message" }));
    expect(screen.getByText("Please write your question.")).toBeInTheDocument();
    expect(screen.getByText(/Please write a name or a family word/)).toBeInTheDocument();
    expect(sentTo("/questions")).toBeUndefined();
    fireEvent.click(screen.getByLabelText("I am asking Kamla directly"));
    fireEvent.change(screen.getByLabelText("Your question"), { target: { value: "Which school did you go to?" } });
    fireEvent.click(screen.getByRole("button", { name: "Make the message" }));
    await waitFor(() => expect(sentTo("/questions")).toMatchObject({ subject_label: null, about_recipient: true, custom_text: "Which school did you go to?" }));
  });
});

describe("SuggestedQuestion", () => {
  const list = [
    { person: person("p1", "Ramesh Iyer", "deceased"), kind: "birth_date", relationship: { ...rel("दादा", "dada")!, label: "grandfather" }, suggested_recipient: person("p2", "Suresh Iyer"), recipient_relationship: rel("पापा", "papa"), about_recipient: false },
    { person: person("p3", "Lila Iyer", "deceased"), kind: "native_village", relationship: null, suggested_recipient: null, recipient_relationship: null, about_recipient: false },
  ];
  it("shows one question at a time and remembers a skip", async () => {
    serve({ "/questions/suggestions": list });
    const { unmount } = renderWithProviders(<SuggestedQuestion />);
    expect(await screen.findByRole("heading", { name: "When was your grandfather born?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ask your father on WhatsApp" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "I know this" })).toHaveAttribute("href", "/t/tree-1/people/p1?tab=events");
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByRole("heading", { name: "Which is Lila's native village?" })).toBeInTheDocument();
    unmount();
    renderWithProviders(<SuggestedQuestion />);
    expect(await screen.findByRole("heading", { name: /Lila/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    fireEvent.click(screen.getByRole("button", { name: "Show skipped questions" }));
    expect(screen.getByRole("heading", { name: "When was your grandfather born?" })).toBeInTheDocument();
  });
  it("shows nothing when there is nothing to ask", async () => {
    serve({ "/questions/suggestions": [] });
    const { container } = renderWithProviders(<SuggestedQuestion />);
    await waitFor(() => expect(calls.length).toBe(1));
    expect(container).toBeEmptyDOMElement();
  });
});

describe("QuestionInbox", () => {
  it("accepts an answer and says where it went", async () => {
    serve({ "POST /api/v1/trees/tree-1/questions/q1/accept": question({ state: "accepted", outcome: "alternative" }), "GET /api/v1/trees/tree-1/questions": { items: [question()] } });
    renderWithProviders(<QuestionInbox />, { tree: makeTree() });
    expect(await screen.findByText(/1932/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add to the profile" }));
    expect((await screen.findAllByText(/Nothing was replaced/)).length).toBeGreaterThan(0);
  });
  it("asks before deleting an answer", async () => {
    serve({ "POST /api/v1/trees/tree-1/questions/q1/dismiss": question({ state: "dismissed" }), "GET /api/v1/trees/tree-1/questions": { items: [question()] } });
    renderWithProviders(<QuestionInbox />);
    fireEvent.click(await screen.findByRole("button", { name: "Do not use" }));
    expect(screen.getByRole("dialog", { name: "Set this answer aside?" })).toBeInTheDocument();
    expect(sentTo("/dismiss")).toBeUndefined();
    fireEvent.click(screen.getAllByRole("button", { name: "Do not use" }).at(-1)!);
    await waitFor(() => expect(sentTo("/dismiss")).toBeDefined());
  });
  it("offers no accept for a withheld answer or one nobody knew", async () => {
    serve({ "GET /api/v1/trees/tree-1/questions": { items: [question({ answer_withheld: true, answer_date: null, can_decide: false }), question({ id: "q2", dont_know: true, answer_date: null })] } });
    renderWithProviders(<QuestionInbox />);
    expect(await screen.findByText(/This detail is private/)).toBeInTheDocument();
    expect(screen.getByText("Suresh does not know the answer.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add to the profile" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Ask someone else" })).toHaveLength(1);
  });
});

describe("AnswerPage", () => {
  const view = { asker_name: "Asha", tree_name: "Iyer parivar", subject_label: "Dada", kind: "birth_date", custom_text: null, language: "en" };
  const open = (q: unknown = view, extra: Record<string, unknown> = {}) => {
    serve({ "/family-questions/open": q, "/family-questions/answer": { message: "ok" }, ...extra });
    renderWithProviders(<AnswerPage />, { tree: null, route: `/answer#${TOKEN}` });
  };

  it("sends an approximate year with a name, and thanks them", async () => {
    open();
    expect(await screen.findByRole("heading", { name: "When was Dada born?" })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("I don't remember exactly"));
    fireEvent.change(screen.getByLabelText("About which year?"), { target: { value: "१९३२" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(screen.getByText(/Please write your name/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Suresh" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("heading", { name: "Thank you!" })).toHaveFocus();
    expect(sentTo("/family-questions/answer")).toEqual({ token: TOKEN, answered_by_name: "Suresh", dont_know: false, text: null, date: { year: 1932, month: null, day: null, about: true } });
    expect(screen.getByRole("link", { name: "Create a free account" })).toHaveAttribute("href", "/register");
    // the token is never part of a request address
    expect(calls.some((c) => c.url.includes(TOKEN))).toBe(false);
  });

  it("explains a date that cannot be right", async () => {
    open();
    fireEvent.change(await screen.findByLabelText("Day"), { target: { value: "31" } });
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(screen.getByText(/Please write the year/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Year"), { target: { value: "1932" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(screen.getByText(/not in the calendar/)).toBeInTheDocument();
    expect(sentTo("/family-questions/answer")).toBeUndefined();
  });

  it("speaks the asker's chosen language, and says 'you' when asked about themselves", async () => {
    open({ ...view, language: "hi", subject_label: null });
    expect(await screen.findByRole("heading", { name: "आपका जन्म कब हुआ था?" })).toBeInTheDocument();
  });

  it("keeps what was written when sending fails", async () => {
    open({ ...view, kind: "memory" }, { "/family-questions/answer": jsonResponse({ error: { code: "rate_limited", message: "x" } }, 429) });
    fireEvent.change(await screen.findByLabelText("Your answer"), { target: { value: "He sang." } });
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Suresh" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("What you wrote is still here");
    expect(screen.getByLabelText("Your answer")).toHaveValue("He sang.");
  });

  it.each([
    ["question_answered", 410, "Already answered"],
    ["question_expired", 410, "This link has expired"],
    ["question_not_found", 404, "This link does not work"],
    ["rate_limited", 429, "The question did not open"],
  ])("explains %s", async (code, status, title) => {
    open(jsonResponse({ error: { code, message: "x" } }, status));
    expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
  });
});
