import { expect, test } from "@playwright/test";
import { api, createPerson, registerWithTree, treeView, openActions } from "./helpers";

for (const width of [1280, 390]) {
  test(`user tree, complete scope and everyday editing at ${width}px`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width, height: 900 });
    const { treeId } = await registerWithTree(context, baseURL!, `Usability family ${width}`);
    const root = `/trees/${treeId}`;
    const me = await createPerson(context, baseURL!, treeId, "Asha", "Example", { profile_status: "living", birth: { date: { precision: "year_only", year: 1990 } } });
    const parent = await createPerson(context, baseURL!, treeId, "Ravi", "Example");
    const grandparent = await createPerson(context, baseURL!, treeId, "Gopal", "Example");
    const child = await createPerson(context, baseURL!, treeId, "Leela", "Example");
    const aunt = await createPerson(context, baseURL!, treeId, "Mala", "Example");
    const disconnected = await createPerson(context, baseURL!, treeId, "Kiran", "Example");
    for (const [a, b] of [[grandparent, parent], [parent, me], [me, child], [grandparent, aunt]]) {
      await api(context, "POST", `${root}/relationships`, { person_a_id: a.id, person_b_id: b.id, type: "biological_parent" }, baseURL);
    }
    const claim = await api<{ id: string }>(context, "POST", `${root}/people/${me.id}/claims`, {}, baseURL);
    await api(context, "POST", `${root}/claims/${claim.id}/approve`, {}, baseURL);
    await page.goto(`/t/${treeId}`);
    await expect(page.getByRole("heading", { name: "Your close family" })).toBeVisible();
    const close = page.getByRole("region", { name: "Immediate family of Asha Example" });
    await expect(close.getByRole("button", { name: /^Leela Example/ })).toBeVisible();
    await expect(close.getByRole("button", { name: /^Gopal Example/ })).toBeVisible(); // the grandparents too
    await page.getByRole("link", { name: "Whole family", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Whole family", exact: true })).toBeVisible();
    let chart = page.getByRole("group", { name: "Family tree chart" });
    await expect(chart.getByRole("button", { name: /^Kiran Example/ })).toBeAttached();
    await expect(chart.getByRole("button", { name: /^Mala Example/ })).toBeAttached();
    await treeView(page, "Both sides of the family");
    await expect(chart.getByRole("button", { name: /^Kiran Example/ })).toHaveCount(0);
    await treeView(page, "Close family");
    await treeView(page, "Whole family");
    await expect(chart.getByRole("button", { name: /^Kiran Example/ })).toBeAttached();
    await treeView(page, "Both sides of the family");
    await page.getByRole("button", { name: "Arrange cards", exact: true }).click();
    const ownCard = chart.getByRole("button", { name: /^Asha Example/ });
    const before = await ownCard.getAttribute("transform");
    await ownCard.focus();
    await ownCard.press("Alt+ArrowRight");
    const moved = await ownCard.getAttribute("transform");
    expect(moved).not.toBe(before);
    await page.reload();
    chart = page.getByRole("group", { name: "Family tree chart" });
    await expect(chart.getByRole("button", { name: /^Asha Example/ })).toHaveAttribute("transform", moved!);
    await page.getByRole("button", { name: "Centre on starting person", exact: true }).click();
    await chart.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await test.info().attach(`usability-tree-${width}`, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });

    await page.goto(`/t/${treeId}/people/${me.id}`);
    // "Edit" opens a short list of what can be changed; every fact also has its own pencil
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByRole("dialog", { name: "What would you like to change?" }).getByRole("button", { name: /^Birth details/ }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByRole("spinbutton", { name: /^Year/ }).fill("1989");
    await dialog.getByLabel("Time (24-hour)").fill("06:30");
    await dialog.getByLabel("Where does this time come from?").selectOption("verbal");
    await dialog.getByLabel("Precision", { exact: true }).selectOption("approximate");
    await dialog.getByLabel("Time zone", { exact: true }).selectOption("Asia/Kolkata");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toBeHidden();
    const saved = await api<{ birth: { date: { year: number }; time: { value: string } } }>(context, "GET", `${root}/people/${me.id}`, undefined, baseURL);
    expect(saved.birth.date.year).toBe(1989);
    expect(saved.birth.time.value).toMatch(/^06:30(?::00)?$/);

    await page.getByRole("button", { name: "Edit ancestral village", exact: true }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox", { name: "Ancestral village (mool gaon)", exact: true }).fill("Example ancestral village");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Example ancestral village", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Add current or past residence", exact: true }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox", { name: "Place", exact: true }).fill("Pune");
    await dialog.getByRole("checkbox", { name: "I currently live here", exact: true }).check();
    await dialog.getByRole("checkbox", { name: "Use as my primary residence", exact: true }).check();
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Pune · Primary", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText("Pune · Primary", { exact: true })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Family", exact: true })).toBeVisible();
    await expect(page.getByRole("tab", { name: "More", exact: true })).toBeVisible();
    await test.info().attach(`usability-profile-${width}`, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });

    await page.getByRole("tab", { name: "Family", exact: true }).click();
    await page.getByRole("listitem").filter({ has: page.getByRole("link", { name: /^Ravi Example/ }) }).getByRole("button", { name: "Edit relationship with Ravi Example", exact: true }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox", { name: "Relationship type", exact: true }).selectOption("adoptive_parent");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("listitem").filter({ has: page.getByRole("link", { name: /^Ravi Example/ }) }).getByText("Adoptive", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Connect existing person", exact: true }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox", { name: "How is this person related?", exact: true }).selectOption("spouse");
    await dialog.getByRole("combobox", { name: "Find person", exact: true }).fill("Kiran");
    await page.getByRole("option", { name: /Kiran Example/ }).click();
    await dialog.getByRole("button", { name: "Add spouse", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("link", { name: /^Kiran Example/ })).toBeVisible();
    // Soft-remove and restore the newly connected synthetic person.
    await page.goto(`/t/${treeId}/people/${disconnected.id}`);
    await openActions(page);
    await page.getByRole("button", { name: "Remove from tree", exact: true }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Remove from tree", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/t/${treeId}/people$`));
    await page.goto(`/t/${treeId}/admin/restore`);
    await page.getByRole("listitem").filter({ hasText: "Kiran Example" }).getByRole("button", { name: "Restore", exact: true }).click();
    await expect(page.getByText("No removed people", { exact: true })).toBeVisible();
  });
}
