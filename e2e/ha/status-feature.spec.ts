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

async function setHarnessValue(
  page: Page,
  domain: "input_number" | "input_text",
  entity: string,
  value: number | string,
) {
  await page.evaluate(
    async ({ domain, entity, value }) => {
      const { hass } = document.querySelector(
        "home-assistant",
      ) as HTMLElement & {
        hass: {
          callService(
            domain: string,
            service: string,
            data: Record<string, unknown>,
          ): Promise<unknown>;
        };
      };
      await hass.callService(domain, "set_value", {
        entity_id: `${domain}.${entity}`,
        value,
      });
    },
    { domain, entity, value },
  );
}

test("renders entity chips with formatted state, the width cap, and a dash when not found", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const longText =
    "A deliberately long note that cannot fit inside one hundred and sixty pixels";
  const feature = await showStatus(page, {
    items: [
      entityItem("sensor.harness_temperature_a", { state_content: "state" }),
      entityItem("sensor.harness_humidity", { state_content: ["state"] }),
      entityItem("input_text.harness_note", { state_content: "state" }),
      entityItem("sensor.does_not_exist", { state_content: "state" }),
      entityItem("sensor.harness_power_a", { state_content: ["name"] }),
    ],
  });
  try {
    await setHarnessValue(page, "input_number", "harness_temperature_a", 0);
    await setHarnessValue(page, "input_text", "harness_note", longText);
    const chips = feature.locator(".item.chip");
    await expect(chips).toHaveCount(4);
    // The fifth item has an unsupported state_content and stays an indicator.
    await expect(feature.locator(".item.indicator")).toHaveCount(1);

    // A zero reading is kept, with Home Assistant's unit and precision.
    await expect(chips.nth(0).locator(".chip-text")).toHaveText(
      /^0(\.0+)?\s*°C$/,
    );
    await expect(chips.nth(1).locator(".chip-text")).toHaveText(/%$/);

    // The long chip is capped at 160px with an ellipsis; the full text stays
    // in the tooltip and the screen-reader label.
    const long = chips.nth(2);
    await expect
      .poll(async () => (await long.boundingBox())?.width)
      .toBeLessThanOrEqual(160);
    expect((await long.boundingBox())?.width).toBe(160);
    expect(
      await long
        .locator(".chip-text")
        .evaluate((el) => el.scrollWidth > el.clientWidth),
    ).toBe(true);
    await expect(long).toHaveAttribute("title", new RegExp(longText));
    await expect(long.locator("button")).toHaveAccessibleName(
      new RegExp(longText),
    );
    // The icon keeps its full size under the cap.
    expect((await long.locator("ha-state-icon").boundingBox())?.width).toBe(18);

    // A chip with no entity shows a dash, the not-found icon, and no marker.
    const missing = chips.nth(3);
    await expect(missing.locator(".chip-text")).toHaveText("—");
    await expect(missing.locator(".marker")).toHaveCount(0);
    await expect(missing.locator("ha-icon")).toBeVisible();
    await expect(missing).toHaveAttribute(
      "title",
      "sensor.does_not_exist, Not found",
    );

    // A chip updates in place as its state changes.
    await setHarnessValue(page, "input_number", "harness_temperature_a", 21.5);
    await expect(chips.nth(0).locator(".chip-text")).toHaveText(/^21\.5/);
    expect(errors).toEqual([]);
  } finally {
    await setHarnessValue(page, "input_number", "harness_temperature_a", 20);
    await setHarnessValue(page, "input_text", "harness_note", "Short");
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

// Home Assistant keeps the dialog element after it closes, so ask whether its
// dialog is showing rather than whether the element exists.
const moreInfo = (page: Page) =>
  page.locator("ha-more-info-dialog").getByRole("dialog");

async function closeMoreInfo(page: Page) {
  await page.keyboard.press("Escape");
  await expect(moreInfo(page)).toBeHidden();
}

test("opens More-info by pointer, Enter, and Space without triggering the card's own action", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const feature = await showStatus(page, {
    items: [
      entityItem("light.harness_light", { name: "Kitchen light" }),
      entityItem("sensor.harness_humidity", {
        tap_action: { action: "more-info", entity: "switch.harness_switch" },
      }),
    ],
  });
  const url = page.url();
  const buttons = feature.locator(".item button");
  await expect(buttons).toHaveCount(2);
  await expect(buttons.nth(0)).toHaveAccessibleName(/^Kitchen light, /);

  await buttons.nth(0).click();
  await expect(moreInfo(page)).toBeVisible();
  await expect(page.locator("ha-more-info-dialog")).toContainText(
    /Harness Light/i,
  );
  await closeMoreInfo(page);

  await buttons.nth(0).focus();
  await page.keyboard.press("Enter");
  await expect(moreInfo(page)).toBeVisible();
  await closeMoreInfo(page);

  await buttons.nth(0).focus();
  await page.keyboard.press("Space");
  await expect(moreInfo(page)).toBeVisible();
  await closeMoreInfo(page);

  // tap_action.entity opens that entity instead.
  await buttons.nth(1).click();
  await expect(moreInfo(page)).toBeVisible();
  await expect(page.locator("ha-more-info-dialog")).toContainText(
    /Harness Switch/i,
  );
  await closeMoreInfo(page);

  // The card's own navigate action never ran.
  expect(page.url()).toBe(url);
  expect(errors).toEqual([]);
});

test("navigate opens its path, and passive items take no taps or focus", async ({
  page,
}) => {
  const session = readSession();
  const feature = await showStatus(page, {
    items: [
      entityItem("light.harness_light", {
        tap_action: {
          action: "navigate",
          navigation_path: `/${session.lab}/feature-layout`,
        },
      }),
      entityItem("switch.harness_switch", { tap_action: { action: "none" } }),
      entityItem("sensor.harness_humidity", {
        tap_action: { action: "toggle" },
      }),
      entityItem("sensor.does_not_exist"),
      entityItem("sensor.harness_power_a", {
        tap_action: { action: "more-info", entity: "sensor.does_not_exist" },
      }),
    ],
  });
  const url = page.url();
  // Only the navigate item is a button; the other four are passive.
  await expect(feature.locator(".item button")).toHaveCount(1);
  await expect(feature.locator(".item")).toHaveCount(5);
  for (const index of [1, 2, 3, 4]) {
    const item = feature.locator(".item").nth(index);
    await item.click();
    await expect(moreInfo(page)).toBeHidden();
    expect(page.url()).toBe(url);
  }
  // Blank row space is isolated too.
  const rowBox = (await rows(feature).boundingBox())!;
  await rows(feature).click({ position: { x: rowBox.width - 6, y: 16 } });
  await expect(moreInfo(page)).toBeHidden();
  expect(page.url()).toBe(url);

  await feature.locator(".item button").click();
  await expect(page).toHaveURL(new RegExp(`/${session.lab}/feature-layout`));
});

test("hides inactive rule items and applies visibility conditions as states change", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const feature = await showStatus(page, {
    items: [
      // Hidden while the light is off; the switch item stays plain-visible.
      entityItem("light.harness_light", { hide_when_inactive: true }),
      // Visible only while the harness light is on.
      entityItem("sensor.harness_humidity", {
        visibility: [
          { condition: "state", entity: "light.harness_light", state: "on" },
        ],
      }),
      // An unsupported condition warns and is skipped, so it never hides the
      // item, including inside `not`.
      entityItem("switch.harness_switch", {
        visibility: [
          { condition: "screen", media_query: "(min-width: 1px)" },
          { condition: "not", conditions: [{ condition: "user", users: [] }] },
        ],
      }),
      // Missing entities stay visible under hide_when_inactive.
      entityItem("light.does_not_exist", { hide_when_inactive: true }),
      entityItem("sensor.harness_power_a", {
        visibility: {
          condition: "numeric_state",
          entity: "sensor.harness_humidity",
          above: 0,
          below: 100,
        },
      }),
    ],
  });
  try {
    await setFixtureState(page, "on");
    await expect(items(feature)).toHaveCount(5);
    await expect(items(feature).nth(3)).toHaveClass(/unavailable/);

    await setFixtureState(page, "off");
    // The hidden-when-inactive light and the light-gated sensor leave; their
    // neighbors close the gap.
    await expect(items(feature)).toHaveCount(3);
    // The not-found item is passive, so only two items have a focus stop.
    await expect(feature.locator(".item button")).toHaveCount(2);
    await expect(items(feature).first()).toHaveAttribute(
      "title",
      /Switch|switch/i,
    );

    await setFixtureState(page, "on");
    await expect(items(feature)).toHaveCount(5);
    expect(errors).toEqual([]);
  } finally {
    await setFixtureState(page, "on");
  }
});
