import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./test-session.ts";
import {
  type Json,
  choose,
  clearButton,
  expectFeature,
  expectItem,
  openEditor,
  otherKeys,
  pickerField,
  readEmitted,
  saveAndCompare,
  selector,
  statusType,
} from "./status-editor-helpers.ts";
import { savedDashboard } from "./feature-fixtures.ts";

// Keys the editor has no control for; every test checks they survive.
const keep = {
  visibility: [
    { condition: "state", entity: "light.harness_light", state: "on" },
  ],
  style_vars: { "--area-hub-status-text-color": "red" },
  mystery: { keep: true },
};
const base = { type: "template", ...keep };

/** The template field with this label; its code editor takes the typing. */
const templateField = (page: Page, editor: Locator, label: string) =>
  editor.locator("ha-selector-template").filter({
    // The color's label follows whether the item has an active rule.
    has: page.locator("p", {
      hasText: new RegExp(
        label === "Color" ? "^(Icon|Active) color$" : `^${label}$`,
      ),
    }),
  });

/** Replace a field's text; an empty string clears it as a user would. */
async function setTemplate(
  page: Page,
  editor: Locator,
  label: string,
  text: string,
) {
  await templateField(page, editor, label).locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+A");
  if (text) await page.keyboard.insertText(text);
  else await page.keyboard.press("Delete");
}

const previewOf = (editor: Locator, field: string) =>
  editor.locator(`.template-preview[data-field="${field}"]`);

const toggle = (editor: Locator, label: string) =>
  selector(editor, "boolean").filter({ hasText: label }).locator("ha-switch");

const pageErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
};

test("template fields: use the selector without its own preview, save plain strings, and clear by removing the key", async ({
  page,
}) => {
  const errors = pageErrors(page);
  const { session, editor } = await openEditor(page, [base]);

  // Home Assistant's own preview renders on its server and can disagree with
  // the dashboard, so the selector is asked not to show it.
  await expect(editor.locator("ha-selector-template")).toHaveCount(5);
  const previewFlags = await editor
    .locator("ha-selector-template")
    .evaluateAll((elements) =>
      elements.map(
        (element) =>
          (
            element as unknown as {
              selector: { template: { preview: boolean } };
            }
          ).selector.template.preview,
      ),
    );
  expect(previewFlags).toEqual([false, false, false, false, false]);
  // Nothing is shown for a field that is not set.
  await expect(editor.locator(".template-preview")).toHaveCount(0);

  await setTemplate(page, editor, "Text", "{{ 1 + 1 }}");
  await expectItem(page, { ...base, text: "{{ 1 + 1 }}" });
  await expect(previewOf(editor, "text")).toHaveText("Result: 2");
  await setTemplate(page, editor, "Icon", "mdi:home");
  await setTemplate(page, editor, "Name", "Front door");
  await expectItem(page, {
    ...base,
    text: "{{ 1 + 1 }}",
    icon: "mdi:home",
    name: "Front door",
  });
  await expect(previewOf(editor, "icon")).toHaveText("Result: mdi:home");
  await expect(previewOf(editor, "name")).toHaveText("Result: Front door");
  await setTemplate(page, editor, "Active", "{{ 1 == 1 }}");
  await setTemplate(page, editor, "Color", "red");
  await expectItem(page, {
    ...base,
    text: "{{ 1 + 1 }}",
    icon: "mdi:home",
    name: "Front door",
    active: "{{ 1 == 1 }}",
    color: "red",
  });
  await expect(previewOf(editor, "active")).toHaveText("Result: true");

  // A literal active value is saved as the string the user typed.
  await setTemplate(page, editor, "Active", "false");
  await expectItem(page, {
    ...base,
    text: "{{ 1 + 1 }}",
    icon: "mdi:home",
    name: "Front door",
    active: "false",
    color: "red",
  });
  await expect(previewOf(editor, "active")).toHaveText("Result: false");

  // Clearing each field removes its key; a blank is never written.
  for (const [label, key] of [
    ["Text", "text"],
    ["Active", "active"],
    ["Icon", "icon"],
    ["Name", "name"],
    ["Color", "color"],
  ] as const) {
    await setTemplate(page, editor, label, "");
    await expect
      .poll(async () => {
        const items = (await page.evaluate(
          () =>
            (window as unknown as { __config: { items: Json[] } }).__config
              .items,
        )) as Json[];
        return key in items[0]!;
      })
      .toBe(false);
  }
  await expectItem(page, base);
  await expect(editor.locator(".template-preview")).toHaveCount(0);
  await setTemplate(page, editor, "Text", "{{ 2 + 2 }}");
  await expectItem(page, { ...base, text: "{{ 2 + 2 }}" });
  await saveAndCompare(page, session);
  expect(errors).toEqual([]);
});

test("template previews: fallbacks say which default is used, and active shows its resolved value", async ({
  page,
}) => {
  const errors = pageErrors(page);
  const { editor } = await openEditor(page, [base]);

  // An unset field names its automatic value in the selector's helper text.
  await expect(templateField(page, editor, "Icon")).toContainText(
    "Automatic: mdi:information-outline",
  );
  await expect(templateField(page, editor, "Name")).toContainText(
    "Automatic: Status",
  );
  await expect(templateField(page, editor, "Color")).toContainText("Neutral");

  // Without an entity the defaults are the template item's own.
  await setTemplate(page, editor, "Icon", "{{ '' }}");
  await expect(templateField(page, editor, "Icon")).not.toContainText(
    "Automatic:",
  );
  await expect(previewOf(editor, "icon")).toHaveText(
    "Empty: using the default icon (mdi:information-outline)",
  );
  await setTemplate(page, editor, "Name", "{{ '' }}");
  await expect(previewOf(editor, "name")).toHaveText('Empty: using "Status"');
  await setTemplate(page, editor, "Text", "{{ '' }}");
  await expect(previewOf(editor, "text")).toHaveText("Empty: the chip shows —");
  await setTemplate(page, editor, "Color", "{{ '' }}");
  await expect(previewOf(editor, "color")).toHaveText(
    "Empty: using the default color",
  );

  // With an entity, the entity supplies the icon and name.
  await pickerField(selector(editor, "entity"), "Entity").click();
  await choose(page, "option", /^Harness Light.*Light/);
  await expectItem(page, {
    ...base,
    entity: "light.harness_light",
    icon: "{{ '' }}",
    name: "{{ '' }}",
    text: "{{ '' }}",
    color: "{{ '' }}",
  });
  await expect(previewOf(editor, "icon")).toHaveText(
    "Empty: using the entity's icon",
  );
  await expect(previewOf(editor, "name")).toHaveText(
    "Empty: using the entity's name",
  );

  // `entity` is the template variable, so a template can read it.
  await setTemplate(page, editor, "Name", "{{ entity }}");
  await expect(previewOf(editor, "name")).toHaveText(
    "Result: light.harness_light",
  );

  // An unusable color falls back, with its warning beside the preview.
  await setTemplate(page, editor, "Color", "{{ 'not-a-color' }}");
  await expect(previewOf(editor, "color")).toHaveText(
    "Not rendered: using the default color",
  );
  await expect(
    editor.locator(".warning", {
      hasText: "not a theme color name or CSS color",
    }),
  ).toHaveCount(1);

  // A misspelled variable renders empty, so `active` is quietly false; the
  // preview shows that while editing.
  await setTemplate(page, editor, "Active", "{{ entty }}");
  await expect(previewOf(editor, "active")).toHaveText("Result: false");
  await expect(
    editor.locator(".warning", {
      hasText: "rendered nothing, not true or false",
    }),
  ).toHaveCount(1);
  await setTemplate(
    page,
    editor,
    "Active",
    "{{ entity == 'light.harness_light' }}",
  );
  await expect(previewOf(editor, "active")).toHaveText("Result: true");
  await expect(editor).not.toContainText("rendered nothing");

  // A function name that does not exist is a render error with its own warning.
  await setTemplate(page, editor, "Text", "{{ stats('x') }}");
  await expect(previewOf(editor, "text")).toHaveText(
    "Not rendered: the chip shows —",
  );
  await expect(
    editor.locator(".warning", { hasText: "template could not be rendered" }),
  ).toHaveCount(1);

  // The note names the engine and links its function list.
  const link = editor.getByRole("link", { name: "ha-nunjucks" });
  await expect(link).toHaveAttribute(
    "href",
    "https://github.com/Nerwyn/ha-nunjucks",
  );
  expect(errors).toEqual([]);
});

test("template item: entity picker, Hide when inactive, and Tap action default to the entity", async ({
  page,
}) => {
  const errors = pageErrors(page);
  const { session, editor } = await openEditor(page, [base]);
  const entity = selector(editor, "entity");
  const action = selector(editor, "ui_action");

  // Hide when inactive needs an active rule.
  await expect(toggle(editor, "Hide when inactive")).toHaveCount(0);
  await setTemplate(page, editor, "Active", "{{ 1 == 2 }}");
  await expect(toggle(editor, "Hide when inactive")).toBeVisible();
  await toggle(editor, "Hide when inactive").click();
  await expectItem(page, {
    ...base,
    active: "{{ 1 == 2 }}",
    hide_when_inactive: true,
  });
  await toggle(editor, "Hide when inactive").click();
  await expectItem(page, { ...base, active: "{{ 1 == 2 }}" });
  await toggle(editor, "Hide when inactive").click();

  // A blank `active` is no rule: the toggle goes, and its value stays saved
  // with a warning that it is ignored.
  await setTemplate(page, editor, "Active", "");
  await expect(toggle(editor, "Hide when inactive")).toHaveCount(0);
  await expectItem(page, { ...base, hide_when_inactive: true });
  await expect(editor.locator(".yaml")).toContainText(
    "is ignored because the item has no active rule",
  );
  await setTemplate(page, editor, "Active", "true");
  await expect(toggle(editor, "Hide when inactive")).toBeVisible();

  // Tap action: the default depends on whether the item has an entity.
  await expect(action).toContainText("Default: None");
  await pickerField(entity, "Entity").click();
  await choose(page, "option", /^Harness Light.*Light/);
  await expectItem(page, {
    ...base,
    entity: "light.harness_light",
    active: "true",
    hide_when_inactive: true,
  });
  await expect(editor).toContainText("Default: More info");
  await pickerField(action, "Tap action").click();
  await choose(page, "menuitem", /^Navigate$/);
  await expectItem(page, {
    ...base,
    entity: "light.harness_light",
    active: "true",
    hide_when_inactive: true,
    tap_action: { action: "navigate" },
  });
  await pickerField(action, "Tap action").click();
  await choose(page, "menuitem", /^Default/i);
  await expectItem(page, {
    ...base,
    entity: "light.harness_light",
    active: "true",
    hide_when_inactive: true,
  });

  // Clearing the optional entity removes the key without a diagnostic.
  await clearButton(entity).click();
  await expectItem(page, { ...base, active: "true", hide_when_inactive: true });
  await expect(editor.locator(".diagnostic")).toHaveCount(0);
  await saveAndCompare(page, session);
  expect(errors).toEqual([]);
});

test("type changes: keep common fields and entity, preserve dormant fields, warn for invalid kept fields", async ({
  page,
}) => {
  const errors = pageErrors(page);
  const entityItem = {
    type: "entity",
    entity: "light.harness_light",
    state_content: "state",
    active_states: ["off"],
    icon: "mdi:home",
    name: [{ type: "area" }],
    color: "red",
    hide_when_inactive: true,
    tap_action: { action: "none" },
    ...keep,
  };
  const { session, editor } = await openEditor(page, [entityItem]);
  const type = selector(editor, "select");

  // To a template item: nothing is converted, and the entity fields stay.
  await pickerField(type, "Type").click();
  await choose(page, "menuitem", /^Template$/);
  await expectItem(page, { ...entityItem, type: "template" });
  // Name parts have no place in a template field: shown empty, with a warning.
  await expect(editor.locator(".warning").first()).toContainText(
    "name parts work only on entity items",
  );
  await expect(editor.locator("ha-selector-template")).toHaveCount(5);
  // The kept entity shows in the template item's own Entity picker.
  await expect(selector(editor, "entity")).toContainText("Harness Light");

  await setTemplate(page, editor, "Text", "{{ 7 }}");
  await setTemplate(page, editor, "Active", "{{ 1 == 1 }}");
  await expectItem(page, {
    ...entityItem,
    type: "template",
    text: "{{ 7 }}",
    active: "{{ 1 == 1 }}",
  });

  // Back to an entity item: its own fields return, the template fields stay
  // as dormant values, and the name warning is gone.
  await pickerField(type, "Type").click();
  await choose(page, "menuitem", /^Entity$/);
  await expectItem(page, {
    ...entityItem,
    text: "{{ 7 }}",
    active: "{{ 1 == 1 }}",
  });
  await expect(editor.locator("ha-selector-template")).toHaveCount(0);
  await expect(toggle(editor, "Show state as text")).toBeVisible();
  await expect(editor).not.toContainText("name parts");

  // A templated icon is invalid on an entity item: it warns, shows nothing in
  // the Icon picker, and renders again once the item is a template item.
  await pickerField(type, "Type").click();
  await choose(page, "menuitem", /^Template$/);
  await setTemplate(page, editor, "Icon", "{{ 'mdi:star' }}");
  await expect(previewOf(editor, "icon")).toHaveText("Result: mdi:star");
  await pickerField(type, "Type").click();
  await choose(page, "menuitem", /^Entity$/);
  const templated = {
    ...entityItem,
    text: "{{ 7 }}",
    active: "{{ 1 == 1 }}",
    icon: "{{ 'mdi:star' }}",
  };
  await expectItem(page, templated);
  await expect(editor.locator(".warning")).toContainText(
    "Templates work only on template items",
  );
  await expect(pickerField(selector(editor, "icon"), "Icon")).toBeVisible();
  await pickerField(type, "Type").click();
  await choose(page, "menuitem", /^Template$/);
  await expect(previewOf(editor, "icon")).toHaveText("Result: mdi:star");
  await expect(editor).not.toContainText(
    "Templates work only on template items",
  );
  await expectFeature(page, {
    ...otherKeys,
    items: [{ ...templated, type: "template" }],
  });
  await saveAndCompare(page, session);
  expect(errors).toEqual([]);
});

test("template items: an existing blank survives an unrelated edit, and the list shows the item", async ({
  page,
}) => {
  const errors = pageErrors(page);
  const item = { ...base, icon: "", text: "", name: "Door", mystery: 1 };
  const { session, editor } = await openEditor(page, [item]);
  await setTemplate(page, editor, "Color", "blue");
  // Blank values keep their meaning and stay until their own field is edited,
  // so this one check reads the emitted configuration directly.
  await expect
    .poll(() => readEmitted(page))
    .toEqual({
      type: statusType,
      ...otherKeys,
      items: [{ ...item, color: "blue" }],
    });
  await editor.locator("button.back").click();
  await expect(editor.locator(".item-row").first()).toContainText("Door");
  await expect(editor.locator(".item-row").first()).toContainText(
    "Template · indicator",
  );
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const saved = await savedDashboard(page, session);
  const stored = (
    saved.views[0]!.sections[0]!.cards[0]!.features as Json[]
  )[0]!;
  expect((stored.items as Json[])[0]).toEqual({ ...item, color: "blue" });
  expect(errors).toEqual([]);
});
