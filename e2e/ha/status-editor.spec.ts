import { expect, type Page } from "@playwright/test";
import { test, resetEditor } from "./test-session.ts";
import { readSession } from "../../dev/ha/session.ts";
import { openCardEditor } from "./editor.ts";
import {
  featureDashboard,
  savedDashboard,
  type EditorDashboard,
} from "./feature-fixtures.ts";

const statusType = "custom:area-hub-status";

const entityItem = (entity: string, extra: Record<string, unknown> = {}) => ({
  type: "entity",
  entity,
  ...extra,
});

/** Open the card editor on a dashboard whose only feature is the status feature. */
async function openStatusEditor(page: Page, status: Record<string, unknown>) {
  const session = readSession();
  const { dashboard, card } = featureDashboard(session);
  card.features = [{ type: statusType, ...status }];
  await resetEditor(page, session, dashboard as EditorDashboard);
  const cardEditor = await openCardEditor(page);
  await cardEditor
    .locator("hui-card-features-editor")
    .getByRole("button", { name: "Edit feature", exact: true })
    .first()
    .click();
  const editor = page.locator("area-hub-status-editor");
  await expect(editor).toBeVisible();
  return { session, editor };
}

const rows = (editor: ReturnType<Page["locator"]>) =>
  editor.locator(".item-row");

async function savedStatus(
  page: Page,
  session: ReturnType<typeof readSession>,
) {
  const saved = await savedDashboard(page, session);
  const card = saved.views[0]!.sections[0]!.cards[0]!;
  return (card.features as Record<string, unknown>[])[0]!;
}

async function saveCard(page: Page) {
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("shows the list with live icons, summaries, and diagnostics", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { editor } = await openStatusEditor(page, {
    items: [
      entityItem("light.harness_light"),
      entityItem("input_number.harness_humidity", { state_content: "state" }),
      entityItem("light.does_not_exist"),
      { type: "entity" },
      { type: "mystery" },
    ],
  });
  await expect(rows(editor)).toHaveCount(5);
  await expect(rows(editor).nth(0).locator("ha-state-icon")).toBeVisible();
  await expect(rows(editor).nth(1)).toContainText("Entity · chip");
  // A missing entity keeps its row, with the not-found marker and a warning.
  await expect(rows(editor).nth(2).locator(".marker")).toHaveText("?");
  await expect(rows(editor).nth(2)).toContainText("1 warning");
  await expect(rows(editor).nth(3)).toContainText("Entity item");
  await expect(rows(editor).nth(3)).toContainText(
    "Not shown: entity: is required",
  );
  await expect(rows(editor).nth(4)).toContainText("Not shown: type:");
  // First item's up button and last item's down button are dimmed in place.
  await expect(
    rows(editor)
      .nth(0)
      .getByRole("button", { name: /^Move .* up$/ }),
  ).toHaveAttribute("aria-disabled", "true");
  await expect(
    rows(editor)
      .nth(4)
      .getByRole("button", { name: /^Move .* down$/ }),
  ).toHaveAttribute("aria-disabled", "true");
  expect(errors).toEqual([]);
});

test("adds, reorders, and deletes items, and Cancel discards the changes", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const original = {
    items: [
      entityItem("light.harness_light"),
      entityItem("switch.harness_switch"),
    ],
  };
  const { session, editor } = await openStatusEditor(page, original);

  await rows(editor)
    .nth(0)
    .getByRole("button", { name: /^Move .* down$/ })
    .click();
  await expect(rows(editor).nth(1)).toContainText("Light");
  await rows(editor)
    .nth(0)
    .getByRole("button", { name: /^Delete / })
    .click();
  await expect(rows(editor)).toHaveCount(1);

  await editor.getByRole("button", { name: "Add entity item" }).click();
  // The stub opens in the item view with the diagnostic above the fields.
  const diagnostic = editor.locator(".diagnostic");
  await expect(diagnostic).toContainText("items[1].entity: is required");
  await expect(editor.locator("ha-form").first()).toBeVisible();
  const diagnosticBox = await diagnostic.boundingBox();
  const fieldBox = await editor.locator("ha-form").nth(1).boundingBox();
  expect(diagnosticBox!.y).toBeLessThan(fieldBox!.y);
  await editor.locator("button.back").click();

  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  expect(await savedStatus(page, session)).toEqual({
    type: statusType,
    ...original,
  });
  expect(errors).toEqual([]);
});

test("saves item changes without writing defaults, and keeps unrelated configuration", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const item = entityItem("light.harness_light", {
    icon: "",
    text: "{{ 1 }}",
    mystery: { keep: true },
    visibility: [{ condition: "state", state: "on" }],
    style_vars: { "--area-hub-status-gap": "4px" },
  });
  const { session, editor } = await openStatusEditor(page, {
    alignment: "end",
    other: true,
    items: [item],
  });
  await rows(editor).nth(0).click();
  // The summary and the warning for a field without a control are visible.
  const yaml = editor.locator(".yaml");
  await expect(yaml).toContainText("Shown only when 1 condition is met");
  await expect(yaml).toContainText("items[0].style_vars");
  // Placeholders show defaults and are not saved.
  await expect(editor).toContainText("on (default for on/off entities)");
  await editor
    .locator("ha-selector-boolean")
    .filter({ hasText: "Hide when inactive" })
    .locator("ha-switch")
    .click();
  await editor.locator("button.back").click();
  await saveCard(page);
  await page.reload();
  expect(await savedStatus(page, session)).toEqual({
    type: statusType,
    alignment: "end",
    other: true,
    items: [{ ...item, hide_when_inactive: true }],
  });
  expect(errors).toEqual([]);
});

test("keeps an open item when YAML edits another, returns to the list when YAML removes it, and preserves the YAML", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { session, editor } = await openStatusEditor(page, {
    items: [
      entityItem("light.harness_light"),
      entityItem("switch.harness_switch"),
    ],
  });
  await rows(editor).nth(1).click();
  const back = editor.locator("button.back");
  await expect(back).toBeVisible();

  // The sub-page's own toggle comes before the dialog footer's card toggle.
  const toggle = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  const setYaml = async (lines: string[]) => {
    await toggle("Show code editor").click();
    await page.locator("ha-code-editor .cm-content").click();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.insertText(lines.join("\n"));
    await toggle("Show visual editor").click();
  };
  const head = [
    `type: ${statusType}`,
    "mystery: kept",
    "style_vars:",
    '  --area-hub-status-gap: "4px"',
    "items:",
  ];
  const light = [
    "  - type: entity",
    "    entity: light.harness_light",
    "    icon: ''",
    "    text: '{{ 1 }}'",
    "    state_content: [last_updated]",
    "    visibility:",
    "      - condition: state",
    "        state: 'on'",
  ];
  const swtch = ["  - type: entity", "    entity: switch.harness_switch"];

  // Editing another item in YAML leaves the open item open.
  await setYaml([...head, ...light, ...swtch]);
  await expect(back).toBeVisible();
  await expect(editor).toContainText("Harness Switch");

  // Removing the open item changes the count, which returns to the list.
  await setYaml([...head, ...light]);
  await expect(editor.locator(".item-row")).toHaveCount(1);
  await expect(back).toHaveCount(0);
  // The unsupported state_content is a warning on its row.
  await expect(rows(editor).first()).toContainText("1 warning");

  await saveCard(page);
  await page.reload();
  expect(await savedStatus(page, session)).toEqual({
    type: statusType,
    mystery: "kept",
    style_vars: { "--area-hub-status-gap": "4px" },
    items: [
      entityItem("light.harness_light", {
        icon: "",
        text: "{{ 1 }}",
        state_content: ["last_updated"],
        visibility: [{ condition: "state", state: "on" }],
      }),
    ],
  });
  expect(errors).toEqual([]);
});
