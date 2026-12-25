import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { api, registerWithTree } from "./helpers";

/**
 * ADR-0041: email, phone and mother tongue on the simplified add-person form, then edited on the
 * profile. Real API and master data, nothing mocked.
 */

test("add a person with email, phone and mother tongue, then edit them", async ({ context, page, baseURL }) => {
  const { treeId } = await registerWithTree(context, baseURL!, "Iyer parivar");
  await page.goto(`/t/${treeId}/people/new`);
  await expect(page.getByRole("heading", { name: "Add a person" })).toBeVisible();

  const name1 = page.getByRole("group", { name: "Name 1" });
  await name1.getByLabel("Given name").fill("Asha");
  await name1.getByLabel("Surname / family name").fill("Iyer");
  await page.getByLabel("Living status").selectOption("living");
  // advanced details stay one click away and the form says which privacy applies
  await expect(page.getByRole("button", { name: "More details" })).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByText(/privacy: Tree default/)).toBeVisible();

  await page.getByRole("button", { name: "More details" }).click();
  // invalid values are explained before anything is saved
  await page.getByLabel("Email").fill("asha@example");
  await page.getByLabel("Phone number").fill("12345");
  await page.getByRole("button", { name: "Save person" }).click();
  await expect(page.getByText("Enter a valid email address, such as name@example.com.")).toBeVisible();
  await expect(page.getByText("Enter a 10-digit mobile number, or an international number starting with +.")).toBeVisible();

  await page.getByLabel("Email").fill("asha.iyer@example.com");
  await page.getByLabel("Phone number").fill("98765 43210");
  await expect(page.getByText("Will be saved as +919876543210")).toBeVisible();

  // the full list of languages in India, searchable in Hindi too
  const tongue = page.getByRole("combobox", { name: "Mother tongue" });
  await tongue.fill("तमि");
  await page.getByRole("option", { name: /^Tamil/ }).click();
  await expect(tongue).toHaveValue("Tamil");

  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Save person" }).click();

  await expect(page.getByRole("heading", { name: "Asha Iyer", level: 1 })).toBeVisible();
  const personId = page.url().split("/people/")[1].split(/[?#/]/)[0];
  const vitals = page.getByRole("region", { name: "Life details" });
  await expect(vitals.getByText("Tamil")).toBeVisible();

  // ---- the contacts are encrypted contact methods: masked until revealed, edited on their tab
  await page.goto(`/t/${treeId}/people/${personId}?tab=addresses`);
  await expect(page.getByText("a***@example.com")).toBeVisible();
  await page.getByRole("button", { name: "Reveal Mobile" }).click();
  await expect(page.getByText("+919876543210")).toBeVisible();
  await page.getByRole("button", { name: "Edit Mobile" }).click();
  const contactDialog = page.getByRole("dialog");
  await contactDialog.getByLabel("Contact value").fill("98111 22233");
  await contactDialog.getByRole("button", { name: "Save contact" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const contacts = await api<{ items: { kind: string; id: string }[] }>(context, "GET", `/trees/${treeId}/people/${personId}/contacts`, undefined, baseURL);
  const mobile = contacts.items.find((c) => c.kind === "mobile")!;
  const revealed = await api<{ value: string }>(context, "GET", `/trees/${treeId}/people/${personId}/contacts/${mobile.id}/reveal`, undefined, baseURL);
  expect(revealed.value).toBe("+919811122233");

  // ---- mother tongue: change to a language that is not listed, from Edit details
  await page.goto(`/t/${treeId}/people/${personId}`);
  await page.getByRole("button", { name: "Edit details" }).click();
  const dialog = page.getByRole("dialog");
  const editTongue = dialog.getByRole("combobox", { name: "Mother tongue" });
  await expect(editTongue).toHaveValue("Tamil");
  await editTongue.fill("Kudmali");
  await page.getByRole("option", { name: "Other (language not listed)" }).click();
  await expect(dialog.getByLabel("Name of the language")).toHaveValue("Kudmali");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("region", { name: "Life details" }).getByText("Kudmali")).toBeVisible();
  const person = await api<{ mother_tongue: string; mother_tongue_code: string | null; privacy_level: string }>(context, "GET", `/trees/${treeId}/people/${personId}`, undefined, baseURL);
  expect(person).toMatchObject({ mother_tongue: "Kudmali", mother_tongue_code: null, privacy_level: "TREE_MEMBERS" });
});
