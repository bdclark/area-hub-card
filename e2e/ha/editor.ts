import { expect, type Page } from "@playwright/test";

export async function openCardEditor(page: Page) {
  const card = page.locator("area-hub-card");
  const editable = page.locator("hui-card-edit-mode").filter({ has: card });
  await editable.hover();
  await editable.locator("ha-icon-button").click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  const editor = page.locator("area-hub-card-editor");
  await expect(editor.locator("hui-card-features-editor")).toBeVisible();
  return editor;
}

export async function saveName(page: Page, name: string) {
  const editor = page.locator("area-hub-card-editor");
  await editor.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("area-hub-card .primary")).toHaveText(name);
}
