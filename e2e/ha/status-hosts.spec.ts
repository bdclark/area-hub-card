import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./test-session.ts";
import { dashboardUrl, readSession } from "../../dev/ha/session.ts";
import type { EditorDashboard } from "./feature-fixtures.ts";

// The status feature's host checks: the picker offers it for the card and for
// Home Assistant's Area Card but not for a Tile card, and the native Area Card
// renders it without running its own tap action.

const statusFeature = {
  type: "custom:area-hub-status",
  items: [
    { type: "entity", entity: "light.harness_light", name: "Kitchen light" },
    {
      type: "entity",
      entity: "sensor.harness_humidity",
      state_content: "state",
    },
    { type: "template", name: "Passive", text: "{{ 1 + 1 }}" },
  ],
};

async function showCards(page: Page, cards: Record<string, unknown>[]) {
  const session = readSession();
  const dashboard = structuredClone(session.editorConfig) as EditorDashboard;
  dashboard.views[0]!.sections[0]!.cards = cards;
  await page.goto(dashboardUrl(session));
  await page.waitForFunction(() => customElements.get("area-hub-status"));
  await page.evaluate(
    async ({ url, config }) => {
      const root = document.querySelector("home-assistant") as HTMLElement & {
        hass: { callWS(message: Record<string, unknown>): Promise<unknown> };
      };
      await root.hass.callWS({
        type: "lovelace/config/save",
        url_path: url,
        config,
      });
    },
    { url: session.dashboard, config: dashboard },
  );
  await page.reload();
  return session;
}

/** Open the visual editor of the card of a type, in dashboard edit mode. */
async function openEditorFor(page: Page, cardTag: string, editorTag: string) {
  const card = page.locator(cardTag);
  await expect(card).toBeVisible();
  const editable = page.locator("hui-card-edit-mode").filter({ has: card });
  await editable.hover();
  await editable.locator("ha-icon-button").click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  const editor = page.locator(editorTag);
  await expect(editor).toBeVisible();
  return editor;
}

async function pickerOptions(page: Page, editor: Locator) {
  // Home Assistant's own card editors keep features in a collapsed panel,
  // while this card's editor opens it.
  const features = editor.locator("hui-card-features-editor");
  await features.waitFor({ state: "attached" });
  const panel = editor.getByText("Features", { exact: true });
  if (!(await features.isVisible()) && (await panel.count()))
    await panel.first().click();
  await features.getByRole("button", { name: "Add feature" }).click();
  const options = page.getByRole("menuitem");
  await expect(options.first()).toBeVisible();
  return (await options.allInnerTexts()).map((text) => text.trim());
}

test("the feature picker offers Area Hub Status for Area Hub Card and the native Area Card, not for a Tile card", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await showCards(page, [
    { type: "custom:area-hub-card", area: "kitchen", features: [] },
  ]);
  let editor = await openEditorFor(
    page,
    "area-hub-card",
    "area-hub-card-editor",
  );
  expect(await pickerOptions(page, editor)).toContain("Area Hub Status");

  await showCards(page, [{ type: "area", area: "kitchen", features: [] }]);
  editor = await openEditorFor(page, "hui-area-card", "hui-area-card-editor");
  expect(await pickerOptions(page, editor)).toContain("Area Hub Status");
  // Adding it opens the feature's own editor under the native card too.
  await page.getByRole("menuitem", { name: "Area Hub Status" }).click();
  await editor
    .getByRole("button", { name: "Edit feature", exact: true })
    .last()
    .click();
  await expect(
    page.locator("hui-sub-element-editor area-hub-status-editor"),
  ).toContainText("Add an item to get started");

  await showCards(page, [
    { type: "tile", entity: "light.harness_light", features: [] },
  ]);
  editor = await openEditorFor(page, "hui-tile-card", "hui-tile-card-editor");
  const options = await pickerOptions(page, editor);
  expect(options.length).toBeGreaterThan(0);
  expect(options).not.toContain("Area Hub Status");
  expect(errors).toEqual([]);
});

test("native Area Card: items render and taps never reach the card's own action", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const session = await showCards(page, [
    {
      type: "area",
      area: "kitchen",
      navigation_path: `/${session_lab()}/actions`,
      features: [statusFeature],
    },
  ]);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  const card = page.locator("hui-area-card");
  const feature = card.locator("area-hub-status");
  await expect(feature).toHaveCount(1);
  const items = feature.locator(".item");
  await expect(items).toHaveCount(3);
  await expect(feature.locator(".row")).toHaveAttribute(
    "aria-label",
    "Kitchen status",
  );
  const url = page.url();
  expect(session.area).toBeTruthy();

  // The compact defaults hold under the native card's feature container, and
  // the row stays inside the card.
  expect((await items.first().boundingBox())?.height).toBe(32);
  const cardBox = await card.locator("ha-card").boundingBox();
  const featureBox = await feature.boundingBox();
  expect(featureBox!.x).toBeGreaterThanOrEqual(cardBox!.x);
  expect(featureBox!.x + featureBox!.width).toBeLessThanOrEqual(
    cardBox!.x + cardBox!.width + 1,
  );
  expect(featureBox!.y + featureBox!.height).toBeLessThanOrEqual(
    cardBox!.y + cardBox!.height + 1,
  );

  // An interactive item opens More-info and does not navigate.
  await items.nth(0).locator("button").click();
  await expect(
    page.locator("ha-more-info-dialog").getByRole("dialog"),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.locator("ha-more-info-dialog").getByRole("dialog"),
  ).toBeHidden();
  expect(page.url()).toBe(url);

  // A passive item and blank space in the row.
  await items.nth(2).click();
  const row = await feature.locator(".row").boundingBox();
  const last = await items.last().boundingBox();
  expect(row && last).toBeTruthy();
  await page.mouse.click(row!.x + row!.width - 4, row!.y + row!.height / 2);
  expect(last!.x + last!.width).toBeLessThan(row!.x + row!.width - 8);
  await page.waitForTimeout(500);
  expect(page.url()).toBe(url);

  // The card's own action still works outside the feature.
  await card.locator("ha-card").click({ position: { x: 20, y: 20 } });
  await expect.poll(() => page.url()).not.toBe(url);
  expect(errors).toEqual([]);
});

function session_lab() {
  return readSession().lab;
}
