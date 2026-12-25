import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { attested, jsonResponse, renderWithProviders } from "../../test/utils";
import { AddPersonPage } from "./AddPersonPage";

const languages = {
  vocabulary: { key: "mother_tongue", description: "", version: 1, allows_custom: false, term_count: 2 },
  items: [
    { code: "bhojpuri", label: "Bhojpuri", labels: { en: "Bhojpuri", hi: "भोजपुरी" }, aliases: [], status: "draft", origin: "global" },
    { code: "ta", label: "Tamil", labels: { en: "Tamil", hi: "तमिल" }, aliases: [], status: "draft", origin: "global" },
  ],
};

function setup() {
  document.cookie = "vsh_csrf=csrf-token";
  const posts: Record<string, unknown>[] = [];
  const inner = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    if (String(url).endsWith("/trees/tree-1/people") && init?.method === "POST") {
      posts.push(JSON.parse(String(init.body)));
      return Promise.resolve(jsonResponse({ id: "new-1", display_name: "Asha Iyer", profile_status: "living", sex_at_birth: null }, 201));
    }
    return Promise.resolve(jsonResponse({}));
  });
  const outer = attested(inner);
  vi.stubGlobal(
    "fetch",
    vi.fn((url: RequestInfo | URL, init?: RequestInit) => (String(url).includes("/vocabularies/mother_tongue") ? Promise.resolve(jsonResponse(languages)) : outer(url, init))),
  );
  renderWithProviders(<AddPersonPage />, { route: "/t/tree-1/people/new" });
  return posts;
}

describe("the first person of a tree", () => {
  it("opens their profile after saving, although the tree is no longer empty", async () => {
    document.cookie = "vsh_csrf=csrf-token";
    let total = 0;
    const outer = attested(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url).endsWith("/people") && init?.method === "POST") {
        total = 1;
        return jsonResponse({ id: "new-1", display_name: "Asha", profile_status: "living", sex_at_birth: null }, 201);
      }
      if (String(url).endsWith("/people-stats")) return jsonResponse({ total, living: total, deceased: 0, gaps: [] });
      return jsonResponse({});
    });
    vi.stubGlobal("fetch", vi.fn(outer));
    renderWithProviders(
      <Routes>
        <Route path="/t/:treeId/people/new" element={<AddPersonPage />} />
        <Route path="/t/:treeId/people/:personId" element={<p>profile page</p>} />
      </Routes>,
      { route: "/t/tree-1/people/new" },
    );
    await userEvent.type(within(await screen.findByRole("group", { name: "Name 1" })).getByLabelText("Given name"), "Asha");
    await userEvent.click(screen.getByRole("button", { name: "Save person" }));
    expect(await screen.findByText("profile page")).toBeInTheDocument();
  });
});

describe("Add a person (ADR-0041)", () => {
  it("keeps the essentials up front and the rest under More details", async () => {
    setup();
    await screen.findByRole("group", { name: "Name 1" });
    for (const name of ["Given name", "Surname / family name", "Living status", "Sex at birth", "Year of birth"]) expect(screen.getByLabelText(name)).toBeVisible();
    expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Date of birth" })).not.toBeInTheDocument();
    // advanced fields are one click away, and the privacy in force is still stated
    const more = screen.getByRole("button", { name: "More details" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(/privacy: Tree default \(Tree members\)/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Who can see this person?")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Time of birth" })).not.toBeInTheDocument();
    await userEvent.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("Who can see this person?")).toBeVisible();
    expect(screen.getByRole("group", { name: "Date of birth" })).toBeVisible();
    expect(screen.getByRole("group", { name: "Time of birth" })).toBeVisible();
    for (const name of ["Email", "Phone number", "Middle names", "Name type", "Occupation"]) expect(screen.getByLabelText(name)).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Mother tongue" })).toBeVisible();
    expect(screen.getByRole("button", { name: /^Add another name/ })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Place of birth" })).toBeVisible();
  });

  it("validates email and phone before saving, then saves them with the mother tongue", async () => {
    const posts = setup();
    const name1 = await screen.findByRole("group", { name: "Name 1" });
    await userEvent.type(within(name1).getByLabelText("Given name"), "Asha");
    await userEvent.type(within(name1).getByLabelText("Surname / family name"), "Iyer");
    await userEvent.selectOptions(screen.getByLabelText("Living status"), "living");
    await userEvent.click(screen.getByRole("button", { name: "More details" }));
    await userEvent.type(screen.getByLabelText("Email"), "asha@example");
    await userEvent.type(screen.getByLabelText("Phone number"), "12345");
    await userEvent.type(screen.getByRole("combobox", { name: "Mother tongue" }), "Tam");
    await userEvent.click(screen.getByRole("button", { name: "Save person" }));

    expect(await screen.findByText("Please fix the errors above before saving.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveAccessibleDescription(/Enter a valid email address/);
    expect(screen.getByLabelText("Phone number")).toHaveAccessibleDescription(/Enter a 10-digit mobile number/);
    expect(screen.getByRole("combobox", { name: "Mother tongue" })).toHaveAccessibleDescription(/Choose a language from the list/);
    expect(posts).toHaveLength(0);

    await userEvent.clear(screen.getByLabelText("Email"));
    await userEvent.type(screen.getByLabelText("Email"), "asha@example.com");
    await userEvent.clear(screen.getByLabelText("Phone number"));
    await userEvent.type(screen.getByLabelText("Phone number"), "98765 43210");
    expect(screen.getByLabelText("Phone number")).toHaveAccessibleDescription("Will be saved as +919876543210");
    await userEvent.click(screen.getByRole("combobox", { name: "Mother tongue" }));
    await userEvent.click(await screen.findByRole("option", { name: /^Tamil/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save person" }));

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({
      profile_status: "living",
      email: "asha@example.com",
      phone: "+919876543210",
      mother_tongue: "Tamil",
      mother_tongue_code: "ta",
    });
    expect(posts[0]).not.toHaveProperty("privacy_level"); // the tree default stays in force
  });

  it("does not ask for email or phone for a deceased person, and saves an Other language", async () => {
    const posts = setup();
    const name1 = await screen.findByRole("group", { name: "Name 1" });
    await userEvent.type(within(name1).getByLabelText("Given name"), "Kamla");
    await userEvent.click(screen.getByRole("button", { name: "More details" }));
    await userEvent.type(screen.getByLabelText("Email"), "kamla@example.com");
    await userEvent.selectOptions(screen.getByLabelText("Living status"), "deceased");
    expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Date of death" })).toBeVisible();
    await userEvent.click(screen.getByRole("combobox", { name: "Mother tongue" }));
    await userEvent.click(await screen.findByRole("option", { name: "Other (language not listed)" }));
    await userEvent.type(screen.getByLabelText("Name of the language"), "Kurmali");
    await userEvent.click(screen.getByRole("button", { name: "Save person" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({ profile_status: "deceased", mother_tongue: "Kurmali" });
    expect(posts[0]).not.toHaveProperty("email");
    expect(posts[0]).not.toHaveProperty("mother_tongue_code");
  });

  it("saves a birth year on its own as a year, and refuses one in the future", async () => {
    const posts = setup();
    const name1 = await screen.findByRole("group", { name: "Name 1" });
    await userEvent.type(within(name1).getByLabelText("Given name"), "Ravi");
    const year = screen.getByLabelText("Year of birth");
    await userEvent.type(year, "2999");
    expect(year).toHaveAccessibleDescription(/future/);
    await userEvent.click(screen.getByRole("button", { name: "Save person" }));
    expect(await screen.findByText("Please fix the errors above before saving.")).toBeInTheDocument();
    expect(posts).toHaveLength(0);
    await userEvent.clear(year);
    await userEvent.type(year, "1984");
    await userEvent.click(screen.getByRole("button", { name: "Save person" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({ birth: { date: { precision: "year_only", year: 1984 } } });
    expect((posts[0].birth as { date: Record<string, unknown> }).date.month ?? null).toBeNull();
  });

  it("opens More details when the birth time there is invalid", async () => {
    setup();
    const name1 = await screen.findByRole("group", { name: "Name 1" });
    await userEvent.type(within(name1).getByLabelText("Given name"), "Ravi");
    await userEvent.click(screen.getByRole("button", { name: "More details" }));
    // a precision with no time is an error (time.err.valueRequired)
    await userEvent.selectOptions(within(screen.getByRole("group", { name: "Time of birth" })).getByLabelText("Precision"), "approximate");
    await userEvent.click(screen.getByRole("button", { name: "More details" })); // closed again
    await userEvent.click(screen.getByRole("button", { name: "Save person" }));
    expect(await screen.findByRole("button", { name: "More details" })).toHaveAttribute("aria-expanded", "true");
  });
});
