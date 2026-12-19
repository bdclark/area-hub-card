import { expect, type Locator, type Page } from "@playwright/test";
import { test, resetEditor } from "./test-session.ts";
import { readSession } from "../../dev/ha/session.ts";
import { openCardEditor } from "./editor.ts";
import {
  featureDashboard,
  setFixtureState,
  type EditorDashboard,
} from "./feature-fixtures.ts";

const entityItem = (entity: string, extra: Record<string, unknown> = {}) => ({
  type: "entity",
  entity,
  ...extra,
});

async function showStatus(
  page: Page,
  status: Record<string, unknown>,
  position = "bottom",
  columns?: number,
) {
  const session = readSession();
  const { dashboard, card } = featureDashboard(session, position);
  Object.assign(card, {
    features: [{ type: "custom:area-hub-status", ...status }],
    ...(columns
      ? {
          grid_options: { columns, rows: "auto" },
        }
      : {}),
  });
  await resetEditor(page, session, dashboard as EditorDashboard);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  const feature = page.locator("area-hub-card area-hub-status");
  await expect(feature).toHaveCount(1);
  return feature;
}

const rows = (feature: Locator) => feature.locator(".row");
const items = (feature: Locator) => feature.locator(".item");

test("registers with the bundle and renders compact entity indicators", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const feature = await showStatus(page, {
    items: [
      entityItem("light.harness_light"),
      entityItem("switch.harness_switch"),
      entityItem("input_number.harness_humidity"),
      entityItem("light.does_not_exist"),
      { type: "entity", entity: "" },
    ],
  });
  try {
    await setFixtureState(page, "on");
    const list = rows(feature);
    await expect(list).toHaveAttribute("role", "list");
    await expect(list).toHaveAttribute("aria-label", "Kitchen status");
    // The blank-entity item renders nothing; the other four do.
    await expect(items(feature)).toHaveCount(4);
    await expect(items(feature).nth(0)).toHaveClass(/active/);
    await expect(items(feature).nth(1)).toHaveClass(/active/);
    await expect(items(feature).nth(2)).toHaveClass(/plain/);

    // The row is 32px although Home Assistant's container sets 42px.
    const box = await items(feature).first().boundingBox();
    expect(box?.height).toBe(32);
    expect(box?.width).toBe(32);

    const missing = items(feature).nth(3);
    await expect(missing).toHaveClass(/unavailable/);
    await expect(missing.locator(".marker")).toHaveText("?");
    await expect(missing).toHaveAttribute(
      "title",
      "light.does_not_exist, Not found",
    );
    await expect(missing.locator("ha-icon")).toBeVisible();

    // ha-state-icon draws the entity's own icon at the default 18px.
    const icon = items(feature).nth(0).locator("ha-state-icon");
    await expect(icon).toBeVisible();
    expect((await icon.boundingBox())?.width).toBe(18);

    await setFixtureState(page, "off");
    await expect(items(feature).nth(0)).toHaveClass(/inactive/);
    await expect(items(feature).nth(1)).toHaveClass(/inactive/);
    expect(errors).toEqual([]);
  } finally {
    await setFixtureState(page, "on");
  }
});

test("item_height resizes the items", async ({ page }) => {
  const feature = await showStatus(page, {
    item_height: 48,
    items: [entityItem("light.harness_light")],
  });
  await expect
    .poll(async () => (await items(feature).first().boundingBox())?.height)
    .toBe(48);
});

for (const alignment of ["start", "end"]) {
  test(`${alignment} alignment places a short row at its edge`, async ({
    page,
  }) => {
    const feature = await showStatus(page, {
      alignment,
      items: [
        entityItem("light.harness_light"),
        entityItem("switch.harness_switch"),
      ],
    });
    const listBox = (await rows(feature).boundingBox())!;
    const firstBox = (await items(feature).first().boundingBox())!;
    if (alignment === "start") expect(firstBox.x - listBox.x).toBeLessThan(2);
    else expect(firstBox.x - listBox.x).toBeGreaterThan(listBox.width / 2);
  });

  test(`${alignment} alignment starts an overflowing row at the first item`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 420, height: 800 });
    const feature = await showStatus(page, {
      alignment,
      items: Array.from({ length: 12 }, () =>
        entityItem("light.harness_light"),
      ),
    });
    await expect(items(feature)).toHaveCount(12);
    const row = rows(feature);
    const state = await row.evaluate((element) => ({
      overflowing: element.scrollWidth > element.clientWidth,
      scrolled: Math.abs(element.scrollLeft),
      firstOffset:
        element.querySelector(".item")!.getBoundingClientRect().left -
        element.getBoundingClientRect().left,
    }));
    expect(state.overflowing).toBe(true);
    expect(state.scrolled).toBe(0);
    expect(state.firstOffset).toBeLessThan(2);
    // Scrolling keeps its position across state updates.
    await row.evaluate((element) => element.scrollTo({ left: 40 }));
    await setFixtureState(page, "off");
    await setFixtureState(page, "on");
    expect(await row.evaluate((element) => element.scrollLeft)).toBe(40);
    await row.evaluate((element) =>
      element.scrollTo({ left: element.scrollWidth }),
    );
    await expect(items(feature).last()).toBeInViewport();
  });
}

test("is offered by the card-features picker and registered after the bundle loads", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const session = readSession();
  const { dashboard } = featureDashboard(session, "bottom");
  await resetEditor(page, session, dashboard as EditorDashboard);
  expect(
    await page.evaluate(() => ({
      defined: Boolean(customElements.get("area-hub-status")),
      entries: (
        window as unknown as { customCardFeatures?: { type: string }[] }
      ).customCardFeatures?.filter(
        (feature) => feature.type === "area-hub-status",
      ).length,
    })),
  ).toEqual({ defined: true, entries: 1 });

  const editor = await openCardEditor(page);
  const features = editor.locator("hui-card-features-editor");
  await features.getByRole("button", { name: "Add feature" }).click();
  await page
    .getByRole("option", { name: "Area Hub Status", exact: true })
    .or(page.getByText("Area Hub Status", { exact: true }))
    .first()
    .click();
  await expect(features.locator(".feature")).toHaveCount(4);
  const added = features.getByRole("button", { name: "Edit feature" }).last();
  await added.click();
  // Without an editor element Home Assistant falls back to YAML, which is
  // what the feature offers until it has a visual editor.
  const sub = page.locator("hui-sub-element-editor");
  await expect(sub.locator("ha-yaml-editor")).toBeVisible();
  await expect(sub).toContainText("Visual editor not supported");
  await expect(sub).toContainText("custom:area-hub-status");
  expect(errors).toEqual([]);
});
