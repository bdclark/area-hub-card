import { expect, type Locator, type Page } from "@playwright/test";
import { test, resetEditor } from "./test-session.ts";
import { readSession } from "../../dev/ha/session.ts";
import { openCardEditor } from "./editor.ts";
import {
  featureDashboard,
  savedDashboard,
  type EditorDashboard,
} from "./feature-fixtures.ts";

const statusType = "custom:area-hub-status";
type Json = Record<string, unknown>;

// Keys the editor has no control for; every test checks they survive.
const keep = {
  visibility: [{ condition: "state", state: "on" }],
  style_vars: { "--area-hub-status-text-color": "red" },
  mystery: { keep: true },
};
const lightItem = { type: "entity", entity: "light.harness_light", ...keep };
const otherKeys = { other: "kept" };

/** Open the status editor on an item (or the list) and record every config it emits. */
async function openEditor(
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

const readEmitted = (page: Page) =>
  page.evaluate(() => (window as unknown as { __config?: Json }).__config);

/** The feature as last emitted by the editor; it must never hold a blank value. */
async function emitted(page: Page): Promise<Json> {
  const config = await readEmitted(page);
  expect(config, "the editor emitted a configuration").toBeDefined();
  expectNoBlanks(config, "feature");
  return config as Json;
}

function expectNoBlanks(value: unknown, path: string) {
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
async function expectFeature(page: Page, feature: Json) {
  await expect
    .poll(() => readEmitted(page))
    .toEqual({ type: statusType, ...feature });
  await emitted(page);
}

const expectItem = (page: Page, item: Json) =>
  expectFeature(page, { ...otherKeys, items: [item] });

/**
 * Press as a pointer does. HA's picker lists ignore a press that lands while
 * the popover is still opening, so let it settle after the target is visible.
 */
async function press(page: Page, target: Locator) {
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
const listOption = (page: Page, text: RegExp) =>
  page.locator("ha-picker-combo-box ha-combo-box-item").filter({
    hasText: new RegExp(
      text.source.replace(/^\^/, "^\\s*").replace(/\$$/, "\\s*$"),
    ),
  });

const choose = (page: Page, role: "option" | "menuitem", name: RegExp) =>
  press(
    page,
    (role === "option"
      ? listOption(page, name)
      : page.getByRole(role, { name })
    ).first(),
  );

/** Save the card and confirm the stored dashboard holds exactly what was emitted. */
async function saveAndCompare(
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

const expectNoDiagnostic = (editor: Locator) =>
  expect(editor.locator(".diagnostic")).toHaveCount(0);

// The pickers' accessible roles differ between Home Assistant releases, so
// these target the elements that both releases render.
const pickerField = (scope: Locator, label: string) =>
  scope.locator(`ha-picker-field[aria-label="${label}"]`);
const clearButton = (scope: Locator) => scope.locator("ha-icon-button.clear");

const selector = (editor: Locator, type: string) =>
  editor.locator(`ha-selector-${type}`);

test("name: custom text, composed parts, and clearing", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { session, editor } = await openEditor(page, [lightItem]);
  const name = selector(editor, "entity_name");

  await name.getByRole("button", { name: "Custom" }).click();
  // Switching the mode changes nothing until a value is entered.
  await name.getByRole("textbox").fill("Kitchen light");
  await expectItem(page, { ...lightItem, name: "Kitchen light" });
  await name.getByRole("textbox").fill("");
  await expectItem(page, lightItem);

  // Composed. Later releases show the default Entity part, so adding the area
  // writes both; 2026.5 starts from an empty list and writes the area alone.
  await name.getByRole("button", { name: "Composed" }).click();
  const defaultPart = name.getByRole("button", { name: "Remove Entity" });
  const showsDefault = (await defaultPart.count()) > 0;
  await name.getByRole("button", { name: "Add" }).click();
  await choose(page, "option", /^Area/);
  await expectItem(page, {
    ...lightItem,
    name: showsDefault
      ? [{ type: "entity" }, { type: "area" }]
      : { type: "area" },
  });
  if (showsDefault) {
    await defaultPart.click();
    // One remaining part is written as a single object, as on the Tile card.
    await expectItem(page, { ...lightItem, name: { type: "area" } });
  }
  // Removing the last part clears the key rather than writing an empty list.
  await name.getByRole("button", { name: "Remove Area" }).click();
  await expectItem(page, lightItem);

  // Once the last part is gone, 2026.5 starts from an empty list while later
  // releases show the default Entity part again. Both then offer a way back
  // to the default name, which must remove the key.
  await name.getByRole("button", { name: "Add" }).click();
  await choose(page, "option", /^Area/);
  await expect
    .poll(async () => ((await readEmitted(page))?.items as Json[])[0]!.name)
    .toBeDefined();
  const restore = name.getByRole("button", { name: "Restore default name" });
  if (await restore.count()) await restore.click();
  else await name.getByRole("button", { name: "Remove Area" }).click();
  await expectItem(page, lightItem);

  await name.getByRole("button", { name: "Custom" }).click();
  await name.getByRole("textbox").fill("Final");
  await expectFeature(page, {
    ...otherKeys,
    items: [{ ...lightItem, name: "Final" }],
  });
  await saveAndCompare(page, session);
  expect(errors).toEqual([]);
});

test("color: picks and clears a color, and labels it for the item's kind", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const plain = {
    type: "entity",
    entity: "sensor.harness_humidity",
    ...keep,
  };
  const { session, editor } = await openEditor(page, [plain]);
  const color = selector(editor, "ui_color");

  // A numeric sensor has no active rule, so the color is its icon color.
  await expect(pickerField(color, "Icon color")).toBeVisible();
  await pickerField(color, "Icon color").click();
  await choose(page, "option", /^Red$/);
  await expectItem(page, { ...plain, color: "red" });
  await clearButton(color).click();
  await expectItem(page, plain);

  // Giving the item active states makes it a rule item: the color is the active color.
  const states = selector(editor, "state");
  await pickerField(states, "Active states").last().click();
  await page.getByRole("textbox").last().fill("high");
  await choose(page, "option", /^Add custom state/);
  await expectItem(page, { ...plain, active_states: ["high"] });
  await expect(pickerField(color, "Active color")).toBeVisible();
  await pickerField(color, "Active color").click();
  await choose(page, "option", /^Deep orange$/);
  await expectItem(page, {
    ...plain,
    active_states: ["high"],
    color: "deep-orange",
  });
  await saveAndCompare(page, session);
  expect(errors).toEqual([]);
});

test("active states: picks a state and a custom value, then clears them", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { session, editor } = await openEditor(page, [lightItem]);
  const states = selector(editor, "state");

  await pickerField(states, "Active states").last().click();
  await choose(page, "option", /^Off$/);
  await expectItem(page, { ...lightItem, active_states: ["off"] });

  await pickerField(states, "Active states").last().click();
  await page.getByRole("textbox").last().fill("custom");
  await choose(page, "option", /^Add custom state/);
  await expectItem(page, { ...lightItem, active_states: ["off", "custom"] });

  await clearButton(states).first().click();
  await expectItem(page, { ...lightItem, active_states: ["custom"] });
  // Clearing the last value removes the key rather than saving an empty list.
  await clearButton(states).first().click();
  await expectItem(page, lightItem);

  await pickerField(states, "Active states").last().click();
  await choose(page, "option", /^On$/);
  await expectItem(page, { ...lightItem, active_states: ["on"] });
  await saveAndCompare(page, session);
  expect(errors).toEqual([]);
});

test("entity: changing it updates the active state choices", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { session, editor } = await openEditor(page, [lightItem]);
  const states = selector(editor, "state");

  const entity = selector(editor, "entity");
  await pickerField(entity, "Entity").click();
  await choose(page, "option", /^Harness Shutter.*Cover/);
  await expectItem(page, { ...lightItem, entity: "cover.harness_shutter" });

  // The picker follows the new entity: a cover offers open and closed.
  await pickerField(states, "Active states").last().click();
  await expect(listOption(page, /^Open$/)).toBeVisible();
  await expect(listOption(page, /^Closed$/)).toBeVisible();
  await expect(listOption(page, /^On$/)).toHaveCount(0);
  await choose(page, "option", /^Closed$/);
  await expectItem(page, {
    ...lightItem,
    entity: "cover.harness_shutter",
    active_states: ["closed"],
  });

  // Clearing the Entity removes the key and returns the item to its stub.
  await clearButton(entity).click();
  await expect(editor.locator(".diagnostic")).toContainText(
    "entity: is required",
  );
  await expectItem(page, {
    type: "entity",
    ...keep,
    active_states: ["closed"],
  });
  await saveAndCompare(page, session);
  expect(errors).toEqual([]);
});

test("entity: a new item shows its diagnostic until an entity is chosen", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { session, editor } = await openEditor(page, [lightItem], {}, false);
  await editor.getByRole("button", { name: "Add entity item" }).click();
  await expect(editor.locator(".diagnostic")).toContainText(
    "items[1].entity: is required",
  );
  await expectFeature(page, {
    ...otherKeys,
    items: [lightItem, { type: "entity" }],
  });
  await pickerField(selector(editor, "entity"), "Entity").click();
  await choose(page, "option", /^Harness Fan.*Fan/);
  await expectFeature(page, {
    ...otherKeys,
    items: [lightItem, { type: "entity", entity: "fan.harness_fan" }],
  });
  await expectNoDiagnostic(editor);
  await saveAndCompare(page, session);
  expect(errors).toEqual([]);
});

test("icon: picks and clears an icon", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { session, editor } = await openEditor(page, [lightItem]);
  const icon = selector(editor, "icon");

  await pickerField(icon, "Icon").click();
  await page.getByRole("textbox").last().fill("mdi:home");
  await choose(page, "option", /^mdi:home$/);
  await expectItem(page, { ...lightItem, icon: "mdi:home" });
  await clearButton(icon).click();
  await expectItem(page, lightItem);
  await pickerField(icon, "Icon").click();
  await choose(page, "option", /^mdi:abacus$/);
  await expectItem(page, { ...lightItem, icon: "mdi:abacus" });
  await saveAndCompare(page, session);
  expect(errors).toEqual([]);
});

test("tap action: navigate with a path, none, and back to the default", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { session, editor } = await openEditor(page, [lightItem]);
  const action = selector(editor, "ui_action");

  await pickerField(action, "Tap action").click();
  await choose(page, "menuitem", /^Navigate$/);
  // Choosing Navigate saves the action alone; no blank path is written.
  await expectItem(page, { ...lightItem, tap_action: { action: "navigate" } });
  await action.locator("ha-navigation-picker ha-picker-field").click();
  await page.getByRole("textbox").last().fill("/area-hub-lab");
  await choose(page, "option", /^Add custom path/);
  await expectItem(page, {
    ...lightItem,
    tap_action: { action: "navigate", navigation_path: "/area-hub-lab" },
  });

  // Like Navigate, URL is saved without a blank address until one is typed.
  await pickerField(action, "Tap action").click();
  await choose(page, "menuitem", /^URL$/);
  await expectItem(page, { ...lightItem, tap_action: { action: "url" } });
  await action.getByRole("textbox").fill("https://example.com");
  await expectItem(page, {
    ...lightItem,
    tap_action: { action: "url", url_path: "https://example.com" },
  });
  await action.getByRole("textbox").fill("");
  await expectItem(page, { ...lightItem, tap_action: { action: "url" } });

  await pickerField(action, "Tap action").click();
  await choose(page, "menuitem", /^Default \(more info\)$/i);
  await expectItem(page, lightItem);

  await pickerField(action, "Tap action").click();
  await choose(page, "menuitem", /^Nothing$/);
  await expectItem(page, { ...lightItem, tap_action: { action: "none" } });
  await saveAndCompare(page, session);
  expect(errors).toEqual([]);
});

test("toggles: Show state as text and Hide when inactive write and remove their keys", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { session, editor } = await openEditor(page, [lightItem]);
  const toggle = (label: string) =>
    selector(editor, "boolean").filter({ hasText: label }).locator("ha-switch");

  await toggle("Show state as text").click();
  await expectItem(page, { ...lightItem, state_content: "state" });
  await toggle("Hide when inactive").click();
  await expectItem(page, {
    ...lightItem,
    state_content: "state",
    hide_when_inactive: true,
  });
  await toggle("Show state as text").click();
  await expectItem(page, { ...lightItem, hide_when_inactive: true });
  await toggle("Hide when inactive").click();
  await expectItem(page, lightItem);
  await toggle("Hide when inactive").click();
  await saveAndCompare(page, session);
  expect(errors).toEqual([]);
});

test("list view: sets and clears item height and alignment", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { session, editor } = await openEditor(page, [lightItem], {}, false);
  const height = editor.getByRole("spinbutton");

  await height.fill("40");
  await expectFeature(page, {
    ...otherKeys,
    item_height: 40,
    items: [lightItem],
  });
  await height.fill("");
  await expectFeature(page, { ...otherKeys, items: [lightItem] });

  await pickerField(selector(editor, "select"), "Alignment").click();
  await choose(page, "menuitem", /^End$/);
  await expectFeature(page, {
    ...otherKeys,
    alignment: "end",
    items: [lightItem],
  });
  await pickerField(selector(editor, "select"), "Alignment").click();
  await choose(page, "menuitem", /^Start$/);
  // Choosing Start writes it explicitly; Clear removes the key.
  await expectFeature(page, {
    ...otherKeys,
    alignment: "start",
    items: [lightItem],
  });
  await clearButton(selector(editor, "select")).click();
  await expectFeature(page, { ...otherKeys, items: [lightItem] });
  await pickerField(selector(editor, "select"), "Alignment").click();
  await choose(page, "menuitem", /^End$/);
  await height.fill("32");
  await expectFeature(page, {
    ...otherKeys,
    alignment: "end",
    item_height: 32,
    items: [lightItem],
  });
  await saveAndCompare(page, session);
  expect(errors).toEqual([]);
});
