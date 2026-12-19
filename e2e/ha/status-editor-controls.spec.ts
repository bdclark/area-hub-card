import { expect } from "@playwright/test";
import { test } from "./test-session.ts";
import {
  type Json,
  choose,
  clearButton,
  expectFeature,
  expectItem,
  expectNoDiagnostic,
  listOption,
  openEditor,
  otherKeys,
  pickerField,
  readEmitted,
  saveAndCompare,
  selector,
} from "./status-editor-helpers.ts";

// Keys the editor has no control for; every test checks they survive.
const keep = {
  visibility: [{ condition: "state", state: "on" }],
  style_vars: { "--area-hub-status-text-color": "red" },
  mystery: { keep: true },
};
const lightItem = { type: "entity", entity: "light.harness_light", ...keep };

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
