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

const featureProblems = (feature: Locator) =>
  feature.evaluate(
    (element) =>
      (
        element as unknown as {
          row: { problems: { level: string; path: string; message: string }[] };
        }
      ).row.problems,
  );

test("renders template items, falls back per field, and follows states", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Poll every frame from the first paint: a raw template must never show,
  // even briefly, in an item's text or tooltip.
  await page.addInitScript(() => {
    const seen = window as unknown as { rawTemplateSeen?: boolean };
    const scan = () => {
      for (const element of document.querySelectorAll("area-hub-status")) {
        const root = element.shadowRoot;
        if (!root) continue;
        const titles = [...root.querySelectorAll("[title]")].map((node) =>
          node.getAttribute("title"),
        );
        if ([root.textContent, ...titles].join(" ").includes("{{"))
          seen.rawTemplateSeen = true;
      }
      requestAnimationFrame(scan);
    };
    scan();
  });
  const feature = await showStatus(page, {
    items: [
      {
        type: "template",
        name: "Open lights",
        text: "{{ (1 if is_state('light.harness_light', 'on') else 0) + (1 if is_state('switch.harness_switch', 'on') else 0) }}",
        active:
          "{{ is_state('light.harness_light', 'on') or is_state('switch.harness_switch', 'on') }}",
        tap_action: { action: "more-info", entity: "switch.harness_switch" },
      },
      {
        type: "template",
        entity: "sensor.harness_temperature_a",
        text: "{{ state_translated(entity) }}",
      },
      entityItem("sensor.harness_temperature_a", { state_content: "state" }),
      { type: "template", name: '{{ "Tom & Jerry\'s" }}' },
      {
        type: "template",
        name: "Broken",
        text: "{{ nope('x') }}",
        icon: "mdi:flash",
        active: true,
      },
      { type: "template", name: "Yes", active: "yes" },
    ],
  });
  try {
    await setFixtureState(page, "on");
    const chip = (index: number) =>
      items(feature).nth(index).locator(".chip-text");
    await expect(chip(0)).toHaveText("2");
    await expect(items(feature).nth(0)).toHaveClass(/active/);
    await expect(items(feature).nth(0).locator(".marker")).toHaveCount(0);

    // The same text, with units, as an entity chip for the same sensor.
    await expect(chip(1)).toHaveText(/°C$/);
    expect(await chip(1).textContent()).toBe(await chip(2).textContent());

    // Entity characters come through as typed, not as HTML entities.
    await expect(items(feature).nth(3)).toHaveAttribute(
      "title",
      "Tom & Jerry's",
    );

    // A broken text template falls back to a dash; icon and rule still work.
    await expect(chip(4)).toHaveText("—");
    await expect(items(feature).nth(4)).toHaveClass(/active/);
    await expect(items(feature).nth(4).locator("ha-icon")).toBeVisible();

    // An unusable active value renders inactive.
    await expect(items(feature).nth(5)).toHaveClass(/inactive/);
    const problems = await featureProblems(feature);
    expect(
      problems.map((problem) => [problem.level, problem.path]).sort(),
    ).toEqual([
      ["warning", "items[4].text"],
      ["warning", "items[5].active"],
    ]);

    // The count and tint follow states although neither is the item's entity.
    await page.evaluate(async () => {
      const { hass } = document.querySelector(
        "home-assistant",
      ) as HTMLElement & {
        hass: {
          callService(d: string, s: string, data: object): Promise<unknown>;
        };
      };
      await hass.callService("input_boolean", "turn_off", {
        entity_id: "input_boolean.harness_light",
      });
    });
    await expect(chip(0)).toHaveText("1");
    await expect(items(feature).nth(0)).toHaveClass(/active/);
    await setFixtureState(page, "off");
    await expect(chip(0)).toHaveText("0");
    await expect(items(feature).nth(0)).toHaveClass(/inactive/);

    // The tap action's own target opens, not the item's (absent) entity.
    await items(feature).nth(0).locator("button").click();
    await expect(moreInfo(page)).toBeVisible();
    await expect(page.locator("ha-more-info-dialog")).toContainText(
      /Harness Switch/i,
    );
    await closeMoreInfo(page);

    expect(
      await page.evaluate(
        () =>
          (window as never as { rawTemplateSeen?: boolean }).rawTemplateSeen,
      ),
    ).toBeFalsy();
    expect(errors).toEqual([]);
  } finally {
    await setFixtureState(page, "on");
  }
});

test("registers the feature only after the template engine has started", async ({
  page,
}) => {
  // ha-nunjucks finishes startup, setting its formatters, only after Home
  // Assistant connects. Record whether that had happened at the moment the
  // feature element was defined.
  await page.addInitScript(() => {
    const record = window as unknown as { engineReadyAtDefine?: boolean };
    const define = customElements.define.bind(customElements);
    customElements.define = (name, ...rest) => {
      if (name === "area-hub-status")
        record.engineReadyAtDefine = Boolean(
          (window as unknown as { haNunjucks?: { numberFormat?: unknown } })
            .haNunjucks?.numberFormat,
        );
      define(name, ...rest);
    };
  });
  const feature = await showStatus(page, {
    items: [{ type: "template", text: "{{ 1 + 1 }}" }],
  });
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { engineReadyAtDefine?: boolean })
          .engineReadyAtDefine,
    ),
  ).toBe(true);
  await expect(items(feature).first().locator(".chip-text")).toHaveText("2");
});

test("template items disappear with a diagnostic when the engine is removed, and entity items keep working", async ({
  page,
}) => {
  const feature = await showStatus(page, {
    items: [
      entityItem("light.harness_light"),
      { type: "template", text: "{{ 1 + 1 }}", active: true },
    ],
  });
  try {
    await setFixtureState(page, "on");
    await expect(items(feature)).toHaveCount(2);
    await page.evaluate(() => {
      delete (window as unknown as { haNunjucks?: unknown }).haNunjucks;
    });
    await setFixtureState(page, "off");
    await expect(items(feature)).toHaveCount(1);
    await expect(items(feature).first()).toHaveClass(/inactive/);
    await expect(feature).not.toContainText("{{");
    expect(await featureProblems(feature)).toEqual([
      {
        level: "diagnostic",
        path: "items[1]",
        message: "Template engine unavailable",
      },
    ]);
  } finally {
    await setFixtureState(page, "on");
  }
});

const computed = (locator: Locator, property: string) =>
  locator.evaluate(
    (element, name) => getComputedStyle(element).getPropertyValue(name),
    property,
  );

test("style overrides: precedence, solid active surface, outlined look, templates and item-scope rejection", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const feature = await showStatus(page, {
    style_vars: { "--area-hub-status-active-color": "rgb(10, 20, 30)" },
    items: [
      // The feature value tints a rule item; no item override.
      entityItem("light.harness_light"),
      // The item's color beats the feature value for this item only.
      entityItem("switch.harness_switch", { color: "rgb(200, 0, 0)" }),
      // A solid surface with a contrasting icon, and an item-local override of
      // the active color that beats both the feature value and `color`.
      entityItem("input_boolean.harness_light", {
        color: "rgb(200, 0, 0)",
        style_vars: {
          "--area-hub-status-active-color": "rgb(0, 100, 0)",
          "--area-hub-status-active-background-opacity": "1",
          "--area-hub-status-active-icon-color": "rgb(255, 255, 255)",
        },
      }),
      // Outlined look: transparent surface and a border; height unchanged.
      entityItem("sensor.harness_humidity", {
        style_vars: {
          "--area-hub-status-neutral-background": "transparent",
          "--area-hub-status-item-border": "2px solid rgb(1, 2, 3)",
        },
      }),
      // A template that follows state, and a gap at item scope that warns.
      entityItem("sensor.harness_power_a", {
        style_vars: {
          "--area-hub-status-plain-color":
            "{{ 'rgb(5, 6, 7)' if is_state('light.harness_light', 'on') else 'not a color' }}",
          "--area-hub-status-gap": "40px",
        },
      }),
    ],
  });
  try {
    await setFixtureState(page, "on");
    await expect(items(feature)).toHaveCount(5);
    const tint = async (index: number) =>
      computed(items(feature).nth(index), "background-color");
    // The tint is a color-mix, which serializes in its own color space, so
    // compare against the same mix made by hand.
    const solid = async (color: string) =>
      page.evaluate((value) => {
        const probe = document.createElement("div");
        probe.style.backgroundColor = value;
        document.body.append(probe);
        const result = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return result;
      }, color);
    const mix = (color: string, percent: number) =>
      solid(`color-mix(in srgb, ${color} ${percent}%, transparent)`);
    expect(await tint(2)).toBe(await mix("rgb(0, 100, 0)", 100));
    expect(await tint(0)).toBe(await mix("rgb(10, 20, 30)", 20));
    expect(await tint(1)).toBe(await mix("rgb(200, 0, 0)", 20));
    expect(
      await computed(items(feature).nth(2).locator("ha-state-icon"), "color"),
    ).toBe("rgb(255, 255, 255)");

    const outlined = items(feature).nth(3);
    await expect(outlined).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(outlined).toHaveCSS("border-top-width", "2px");
    expect((await outlined.boundingBox())?.height).toBe(32);

    // The item-scope gap warns and leaves the row's spacing unchanged.
    const first = (await items(feature).nth(0).boundingBox())!;
    const second = (await items(feature).nth(1).boundingBox())!;
    expect(second.x - (first.x + first.width)).toBe(6);
    expect(
      (await featureProblems(feature)).map((p) => `${p.path}: ${p.message}`),
    ).toEqual([
      'items[4].style_vars["--area-hub-status-gap"]: not allowed at item scope',
    ]);

    // The template follows state; an unusable result removes the override
    // and warns.
    await expect(items(feature).nth(4).locator("ha-state-icon")).toHaveCSS(
      "color",
      "rgb(5, 6, 7)",
    );
    await setFixtureState(page, "off");
    await expect
      .poll(async () =>
        (await featureProblems(feature)).map((p) => p.path).sort(),
      )
      .toEqual([
        'items[4].style_vars["--area-hub-status-gap"]',
        'items[4].style_vars["--area-hub-status-plain-color"]',
      ]);
    expect(errors).toEqual([]);
  } finally {
    await setFixtureState(page, "on");
  }
});

test("the active color is inherited from the host card or a theme, and an item color still wins", async ({
  page,
}) => {
  const session = readSession();
  const { dashboard, card } = featureDashboard(session);
  const status = (extra: Record<string, unknown>[] = []) => [
    {
      type: "custom:area-hub-status",
      items: [
        entityItem("light.harness_light"),
        entityItem("switch.harness_switch", { color: "rgb(200, 0, 0)" }),
        ...extra,
      ],
    },
  ];
  // Two cards on one dashboard: only the first sets the variable.
  const other = structuredClone(card);
  Object.assign(card, {
    features: status(),
    style_vars: { "--area-hub-status-active-color": "rgb(10, 20, 30)" },
  });
  Object.assign(other, { features: status(), style_vars: {} });
  await resetEditor(page, session);
  // `resetEditor` expects a single card, so the second one is saved after it.
  dashboard.views[0]!.sections[0]!.cards.push(other);
  await page.evaluate(
    async ({ url_path, config }) => {
      const root = document.querySelector("home-assistant") as HTMLElement & {
        hass: {
          callWS: (message: Record<string, unknown>) => Promise<unknown>;
        };
      };
      await root.hass.callWS({
        type: "lovelace/config/save",
        url_path,
        config,
      });
    },
    { url_path: session.dashboard, config: dashboard },
  );
  await page.reload();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  const features = page.locator("area-hub-card area-hub-status");
  await expect(features).toHaveCount(2);
  const [own, unrelated] = [features.nth(0), features.nth(1)];
  try {
    await setFixtureState(page, "on");
    await expect(items(own)).toHaveCount(2);
    await expect(items(unrelated)).toHaveCount(2);
    // The tint is a color-mix; compare against the same mix made by hand.
    const mix = (color: string) =>
      page.evaluate((value) => {
        const probe = document.createElement("div");
        probe.style.backgroundColor = `color-mix(in srgb, ${value} 20%, transparent)`;
        document.body.append(probe);
        const result = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return result;
      }, color);
    const tint = (feature: Locator, index: number) =>
      computed(items(feature).nth(index), "background-color");
    const themeless = await tint(unrelated, 0);

    // The host card's variable reaches its own feature only.
    expect(await tint(own, 0)).toBe(await mix("rgb(10, 20, 30)"));
    expect(themeless).not.toBe(await mix("rgb(10, 20, 30)"));
    expect(await tint(own, 1)).toBe(await mix("rgb(200, 0, 0)"));

    // A theme sets variables on the document root, and every feature inherits
    // them. The harness has no theme switch, so this sets the variable on the
    // root as a theme would; it emulates the theme rather than applying one.
    await page.evaluate(() =>
      document.documentElement.style.setProperty(
        "--area-hub-status-active-color",
        "rgb(0, 90, 0)",
      ),
    );
    try {
      expect(await tint(unrelated, 0)).toBe(await mix("rgb(0, 90, 0)"));
      // The host card's own setting is closer than the theme.
      expect(await tint(own, 0)).toBe(await mix("rgb(10, 20, 30)"));
      // An item's color still wins, for that item only.
      expect(await tint(unrelated, 1)).toBe(await mix("rgb(200, 0, 0)"));
      expect(await tint(own, 1)).toBe(await mix("rgb(200, 0, 0)"));
    } finally {
      await page.evaluate(() =>
        document.documentElement.style.removeProperty(
          "--area-hub-status-active-color",
        ),
      );
    }
  } finally {
    await setFixtureState(page, "on");
  }
});

test("a feature style height is ignored with a warning once item_height is set", async ({
  page,
}) => {
  const feature = await showStatus(page, {
    style_vars: { "--feature-height": "28px", "--area-hub-status-gap": "10px" },
    items: [
      entityItem("light.harness_light"),
      entityItem("switch.harness_switch"),
    ],
  });
  await expect
    .poll(async () => (await items(feature).first().boundingBox())?.height)
    .toBe(28);
  const withHeight = await showStatus(page, {
    item_height: 40,
    style_vars: { "--feature-height": "28px", "--area-hub-status-gap": "10px" },
    items: [
      entityItem("light.harness_light"),
      entityItem("switch.harness_switch"),
    ],
  });
  await expect
    .poll(async () => (await items(withHeight).first().boundingBox())?.height)
    .toBe(40);
  const first = (await items(withHeight).nth(0).boundingBox())!;
  const second = (await items(withHeight).nth(1).boundingBox())!;
  // Other feature style values still apply.
  expect(second.x - (first.x + first.width)).toBe(10);
  expect(await featureProblems(withHeight)).toEqual([
    {
      level: "warning",
      path: "item_height",
      message:
        "takes precedence over the height set in style_vars, which is ignored",
    },
  ]);
});
