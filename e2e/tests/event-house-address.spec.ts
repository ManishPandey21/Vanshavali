import { expect, test } from "@playwright/test";
import { api, createPerson, registerWithTree } from "./helpers";

/**
 * ADR-0056: a life event carries a full house address, added from the event dialog with India
 * Post's offices for the PIN, kept on the person's Addresses tab and hidden from a viewer.
 */
for (const width of [1280, 390]) {
  test(`add a house address with a PIN lookup to a residence event at ${width}px`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width, height: 900 });
    const { treeId } = await registerWithTree(context, baseURL!, `House address family ${width}`);
    const person = await createPerson(context, baseURL!, treeId, "Manoj", "Pandey", { profile_status: "living" });

    await page.goto(`/t/${treeId}/people/${person.id}?tab=events`);
    await page.getByRole("button", { name: "Add event" }).click();
    const dialog = page.getByRole("dialog", { name: /event/i }).first();
    await dialog.getByLabel("Event type").selectOption("residence");
    await dialog.getByRole("combobox", { name: "Place" }).fill("Phulpur");

    const house = dialog.getByRole("group", { name: "House address" });
    await expect(house).toContainText("This person has no addresses yet.");
    await house.getByRole("button", { name: "Add a new house address" }).click();

    const add = page.getByRole("dialog", { name: "Add address" });
    await add.getByLabel("Building or house").fill("Pandey Niwas, House 14");
    await add.getByRole("textbox", { name: "Street", exact: true }).fill("Station Road");
    await add.getByLabel("Locality or village").fill("Phulpur");
    await add.getByLabel("PIN code").fill("212402");
    const office = add.getByRole("button", { name: /Use Phulpur S\.O post office/ });
    await expect(office).toBeVisible();
    await expect(add.getByRole("button", { name: /Use Rampur B\.O post office/ })).toBeVisible();
    await expect(add.getByText(/from India Post/)).toBeVisible();
    await office.click();
    await expect(add.getByRole("textbox", { name: "Post office" })).toHaveValue("Phulpur S.O");
    await expect(add.getByRole("textbox", { name: "District", exact: true })).toHaveValue("Prayagraj");
    await expect(add.getByRole("textbox", { name: "State", exact: true })).toHaveValue("Uttar Pradesh");
    await expect(add.getByLabel("Use as primary current address")).not.toBeChecked();
    await add.getByRole("button", { name: "Save address" }).click();
    await expect(add).toBeHidden();

    await expect(house.getByLabel("Address")).not.toHaveValue("");
    await expect(house).toContainText("Pandey Niwas, House 14, Station Road, Phulpur, Prayagraj, Uttar Pradesh, 212402");
    await expect(house).toContainText("Post office: Phulpur S.O");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toBeHidden();

    const card = page.getByRole("article", { name: /Residence/ });
    await expect(card).toContainText("Pandey Niwas, House 14, Station Road");
    await expect(card).toContainText("Post office: Phulpur S.O");

    // the address lives on the Addresses tab, once
    await page.goto(`/t/${treeId}/people/${person.id}?tab=addresses`);
    await expect(page.getByText("Pandey Niwas, House 14, Station Road")).toHaveCount(1);

    // the server agrees, and the place was not overwritten with private text
    const events = await api<{ type: string; place_as_recorded: string | null; address: { post_office: string } | null }[]>(
      context,
      "GET",
      `/trees/${treeId}/people/${person.id}/events`,
      undefined,
      baseURL!,
    );
    const residence = events.find((e) => e.type === "residence")!;
    expect(residence.address?.post_office).toBe("Phulpur S.O");
    expect(residence.place_as_recorded ?? "").not.toContain("Pandey Niwas");
  });
}
