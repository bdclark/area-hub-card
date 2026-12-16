import { expect } from "@playwright/test";
import { test, resetEditor } from "./test-session.ts";
import { readSession } from "../../dev/ha/session.ts";
import { openCardEditor, saveName } from "./editor.ts";
import { featureDashboard, savedDashboard } from "./feature-fixtures.ts";

test("edits and reorders custom rows without losing nested or unrelated configuration", async ({
  page,
}) => {
  const session = readSession();
  const { dashboard, card } = featureDashboard(session, "inline");
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await resetEditor(page, session, dashboard);
  const editor = await openCardEditor(page);
  const features = editor.locator("hui-card-features-editor");
  await features
    .getByRole("button", { name: "Edit feature", exact: true })
    .nth(1)
    .click();
  const customEditor = page.locator("custom-features-row-editor");
  await expect(customEditor).toBeVisible();
  await customEditor.locator(".edit-icon").click();
  await customEditor
    .getByRole("heading", { name: "Appearance", exact: true })
    .click();
  const label = customEditor.getByRole("textbox", {
    name: "Label",
    exact: true,
  });
  await label.fill("Edited light {{ value }}");
  await label.press("Tab");
  await customEditor.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Back", exact: true }).first().click();
  await expect(features).toBeVisible();

  const rows = features.locator(".feature");
  await rows.nth(1).locator(".handle").dragTo(rows.nth(0));
  await expect(rows.nth(0)).toContainText("Custom features row");
  await saveName(page, "Custom editor round trip");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.reload();

  const expected = structuredClone(dashboard);
  const expectedCard = expected.views[0]!.sections[0]!.cards[0]!;
  const originalFeatures = card.features as {
    type: string;
    entries?: { label: string }[];
  }[];
  const edited = structuredClone(originalFeatures[1]!);
  edited.entries![0]!.label = "Edited light {{ value }}";
  expectedCard.features = [edited, originalFeatures[0], originalFeatures[2]];
  expectedCard.name = "Custom editor round trip";
  expect(await savedDashboard(page, session)).toEqual(expected);

  const slots = page.locator("area-hub-card .slot");
  await expect(
    slots.nth(0).locator("custom-feature-button .label"),
  ).toContainText("Edited light");
  await expect(
    slots.nth(1).locator("hui-area-controls-card-feature"),
  ).toBeVisible();
  await expect(
    slots.nth(2).locator("custom-feature-button .label"),
  ).toContainText("Switch");

  await page.goto(`${session.url}/${session.dashboard}/editor?edit=1`);
  await openCardEditor(page);
  await page
    .getByRole("button", { name: "Show code editor", exact: true })
    .click();
  await expect(editor).toHaveCount(0);
  await page
    .getByRole("button", { name: "Show visual editor", exact: true })
    .click();
  await expect(features).toBeVisible();
  await features
    .getByRole("button", { name: "Edit feature", exact: true })
    .first()
    .click();
  await expect(customEditor).toBeVisible();
  await customEditor.locator(".edit-icon").click();
  await customEditor
    .getByRole("heading", { name: "Appearance", exact: true })
    .click();
  await expect(label).toHaveValue("Edited light {{ value }}");
  await customEditor.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Back", exact: true }).first().click();
  await expect(features).toBeVisible();
  await saveName(page, "Second visual save");
  expectedCard.name = "Second visual save";
  expect(await savedDashboard(page, session)).toEqual(expected);
  expect(errors).toEqual([]);
});
