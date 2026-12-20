import { expect, type Locator, type Page } from "@playwright/test";
import { resetEditor } from "./test-session.ts";
import { readSession } from "../../dev/ha/session.ts";
import { openCardEditor } from "./editor.ts";
import {
  featureDashboard,
  savedDashboard,
  type EditorDashboard,
} from "./feature-fixtures.ts";

export const statusType = "custom:area-hub-status";
export type Json = Record<string, unknown>;

/** Unrelated feature settings every test checks survive an edit. */
export const otherKeys = { other: "kept" };

/** Open the status editor on an item (or the list) and record every config it emits. */
export async function openEditor(
  page: Page,
  items: Json[],
  feature: Json = {},
  openFirst = true,
) {
  const session = readSession();
  // The dialog scrolls, but a tall viewport keeps every control in reach.
  await page.setViewportSize({ width: 1280, height: 1500 });
  const { dashboard, card } = featureDashboard(session);
  card.features = [{ type: statusType, ...otherKeys, ...feature, items }];
  await resetEditor(page, session, dashboard as EditorDashboard);
  const cardEditor = await openCardEditor(page);
  await cardEditor
    .locator("hui-card-features-editor")
    .getByRole("button", { name: "Edit feature", exact: true })
    .first()
    .click();
  const editor = page.locator("area-hub-status-editor");
  await expect(editor).toBeVisible();
  await editor.evaluate((element) =>
    element.addEventListener("config-changed", (event) => {
      (window as unknown as { __config: unknown }).__config = (
        event as CustomEvent
      ).detail.config;
    }),
  );
  if (openFirst) {
    await editor.locator(".item-row").first().click();
    await expect(editor.locator("ha-selector-entity")).toBeVisible();
  }
  return { session, editor };
}

export const readEmitted = (page: Page) =>
  page.evaluate(() => (window as unknown as { __config?: Json }).__config);

/** The feature as last emitted by the editor; it must never hold a blank value. */
export async function emitted(page: Page): Promise<Json> {
  const config = await readEmitted(page);
  expect(config, "the editor emitted a configuration").toBeDefined();
  expectNoBlanks(config, "feature");
  return config as Json;
}

export function expectNoBlanks(value: unknown, path: string) {
  expect(value, `${path} is not null`).not.toBeNull();
  expect(value, `${path} is not an empty string`).not.toBe("");
  expect(value, `${path} is defined`).not.toBeUndefined();
  if (Array.isArray(value))
    value.forEach((v, i) => expectNoBlanks(v, `${path}[${i}]`));
  else if (typeof value === "object")
    for (const [key, v] of Object.entries(value as Json))
      expectNoBlanks(v, `${path}.${key}`);
}

// Pickers emit after a short delay, so wait for the value, then check it.
export async function expectFeature(page: Page, feature: Json) {
  await expect
    .poll(() => readEmitted(page))
    .toEqual({ type: statusType, ...feature });
  await emitted(page);
}

export const expectItem = (page: Page, item: Json) =>
  expectFeature(page, { ...otherKeys, items: [item] });

/**
 * Press as a pointer does. HA's picker lists ignore a press that lands while
 * the popover is still opening, so let it settle after the target is visible.
 */
export async function press(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  await page.waitForTimeout(300);
  await target.hover();
  await page.mouse.down();
  await page.mouse.up();
}

/**
 * A picker's list entry. Its role and accessible name differ between Home
 * Assistant releases, so match the entry's rendered text, which 2026.5 pads
 * with whitespace.
 */
export const listOption = (page: Page, text: RegExp) =>
  page.locator("ha-picker-combo-box ha-combo-box-item").filter({
    hasText: new RegExp(
      text.source.replace(/^\^/, "^\\s*").replace(/\$$/, "\\s*$"),
    ),
  });

export const choose = (page: Page, role: "option" | "menuitem", name: RegExp) =>
  press(
    page,
    (role === "option"
      ? listOption(page, name)
      : page.getByRole(role, { name })
    ).first(),
  );

/** Save the card and confirm the stored dashboard holds exactly what was emitted. */
export async function saveAndCompare(
  page: Page,
  session: ReturnType<typeof readSession>,
) {
  const expected = await emitted(page);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const saved = await savedDashboard(page, session);
  const card = saved.views[0]!.sections[0]!.cards[0]!;
  const stored = (card.features as Json[])[0]!;
  expectNoBlanks(stored, "saved feature");
  expect(stored).toEqual(expected);
}

export const expectNoDiagnostic = (editor: Locator) =>
  expect(editor.locator(".diagnostic")).toHaveCount(0);

// The pickers' accessible roles differ between Home Assistant releases, so
// these target the elements that both releases render.
export const pickerField = (scope: Locator, label: string) =>
  scope.locator(`ha-picker-field[aria-label="${label}"]`);
export const clearButton = (scope: Locator) =>
  scope.locator("ha-icon-button.clear");

/**
 * The Active states chip list: the editor's second `select` selector, after
 * the item type dropdown.
 */
export const activeStates = (editor: Locator) =>
  editor.locator("ha-selector-select").nth(1);

/**
 * The control that opens the state list: named "Add" in later releases and
 * after the field's label in 2026.5.
 */
export const addState = (states: Locator) =>
  states.getByRole("button", { name: /^(Add|Active states)$/ });

export const selector = (editor: Locator, type: string) =>
  editor.locator(`ha-selector-${type}`);
