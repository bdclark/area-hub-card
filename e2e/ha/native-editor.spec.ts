import { expect } from "@playwright/test";
import { test, resetEditor } from "./test-session.ts";
import { readSession } from "../../dev/ha/session.ts";
import { openCardEditor, saveName } from "./editor.ts";

test("boots real HA and round-trips through the native feature editor", async ({
  page,
}) => {
  await resetEditor(page, readSession());
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const card = page.locator("area-hub-card");
  await expect(card.getByText("Kitchen", { exact: true })).toBeVisible();
  await expect(card.locator(".secondary")).toHaveText(/^21(?:\.0)? °C$/);
  await expect(card.locator(".icon-target")).toHaveClass(/active/);
  await expect(card.locator("service-call")).toBeVisible();
  const editor = await openCardEditor(page);
  await expect(
    editor
      .getByText("Lighting switch", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    editor
      .getByText("Custom features row", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await editor
    .getByRole("button", { name: "Edit feature", exact: true })
    .first()
    .click();
  await expect(page.getByText("Feature editor", { exact: true })).toBeVisible();
  await expect(
    page.locator("hui-area-controls-card-feature-editor"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(editor.locator("hui-card-features-editor")).toBeVisible();
  await saveName(page, "Edited kitchen");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.reload();
  await expect(page.locator("area-hub-card .primary")).toHaveText(
    "Edited kitchen",
  );
  expect(errors).toEqual([]);
});
