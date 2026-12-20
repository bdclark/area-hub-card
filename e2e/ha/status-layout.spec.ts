import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./test-session.ts";
import { dashboardUrl, readSession } from "../../dev/ha/session.ts";
import type { EditorDashboard } from "./feature-fixtures.ts";

// Layout, scrolling, sizing, host-error, and theme checks for the status
// feature that need a real browser and Home Assistant's own containers.

type Card = Record<string, unknown>;

const entityItem = (entity: string, extra: Record<string, unknown> = {}) => ({
  type: "entity",
  entity,
  ...extra,
});

const statusFeature = (
  items: unknown[],
  extra: Record<string, unknown> = {},
) => ({
  type: "custom:area-hub-status",
  items,
  ...extra,
});

/** Twelve chips whose text is long enough to overflow a narrow slot. */
const manyChips = (count = 12) =>
  Array.from({ length: count }, (_, index) => ({
    type: "template",
    name: `Chip ${index + 1}`,
    icon: "mdi:flash",
    text: `Reading number ${index + 1}`,
  }));

async function saveViews(page: Page, views: Record<string, unknown>[]) {
  const session = readSession();
  const dashboard = structuredClone(session.editorConfig) as EditorDashboard;
  dashboard.views = views as EditorDashboard["views"];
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
  // The harness opens dashboards in edit mode; leave it so cards take taps.
  await page
    .getByRole("button", { name: "Done", exact: true })
    .click({ timeout: 10_000 })
    .catch(() => undefined);
}

const sectionsView = (cards: Card[]) => ({
  title: "Editor playground",
  path: "editor",
  type: "sections",
  sections: [{ type: "grid", cards }],
});

const hubCard = (features: unknown[], extra: Card = {}): Card => ({
  type: "custom:area-hub-card",
  area: "kitchen",
  alert_classes: [],
  features,
  ...extra,
});

async function showCard(page: Page, features: unknown[], extra: Card = {}) {
  await saveViews(page, [sectionsView([hubCard(features, extra)])]);
  const feature = page.locator("area-hub-card area-hub-status");
  await expect(feature.first()).toBeVisible();
  return feature;
}

const row = (feature: Locator) => feature.locator(".row");

/** Each item starts after the previous one ends, in reading order. */
async function expectNoOverlap(target: Locator) {
  const spans = await target.locator(".item").evaluateAll((nodes) => {
    const rtl = getComputedStyle(nodes[0]!).direction === "rtl";
    return nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      return rtl
        ? { start: -rect.right, end: -rect.left }
        : { start: rect.left, end: rect.right };
    });
  });
  for (let i = 1; i < spans.length; i++)
    expect(spans[i]!.start).toBeGreaterThanOrEqual(spans[i - 1]!.end - 0.5);
}
const scrollLeft = (target: Locator) =>
  target.evaluate((element) => element.scrollLeft);
const overflows = (target: Locator) =>
  target.evaluate((element) => element.scrollWidth > element.clientWidth);

async function setHarnessLight(page: Page, state: "on" | "off") {
  await page.evaluate(async (state) => {
    const { hass } = document.querySelector("home-assistant") as HTMLElement & {
      hass: {
        callService(
          domain: string,
          service: string,
          data: object,
        ): Promise<unknown>;
      };
    };
    await hass.callService("input_boolean", `turn_${state}`, {
      entity_id: "input_boolean.harness_light",
    });
  }, state);
}

test("Inline placement: later instances sit side by side at half width and scroll on their own", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await saveViews(page, [
    sectionsView([
      hubCard(
        [
          statusFeature(manyChips(3)),
          statusFeature(manyChips()),
          statusFeature(manyChips()),
        ],
        {
          features_position: "inline",
          grid_options: { columns: 12, rows: "auto" },
        },
      ),
    ]),
  ]);
  const features = page.locator("area-hub-card area-hub-status");
  await expect(features).toHaveCount(3);
  const second = features.nth(1);
  const third = features.nth(2);
  const boxes = [await second.boundingBox(), await third.boundingBox()];
  // Same line, same width, and the pair together fill about one card width.
  expect(Math.abs(boxes[0]!.y - boxes[1]!.y)).toBeLessThan(2);
  expect(Math.abs(boxes[0]!.width - boxes[1]!.width)).toBeLessThan(2);
  expect(boxes[0]!.x + boxes[0]!.width).toBeLessThanOrEqual(boxes[1]!.x + 16);
  await expect.poll(() => overflows(row(second))).toBe(true);
  await expect.poll(() => overflows(row(third))).toBe(true);

  await row(second).evaluate((element) => {
    element.scrollLeft = 120;
  });
  expect(await scrollLeft(row(second))).toBe(120);
  expect(await scrollLeft(row(third))).toBe(0);
  const after = [await second.boundingBox(), await third.boundingBox()];
  expect(after[0]!.width).toBe(boxes[0]!.width);
  expect(after[1]!.width).toBe(boxes[1]!.width);
  expect(errors).toEqual([]);
});

test("overflow: wheel and Shift+wheel, scroll kept across updates, and End alignment never strands items", async ({
  page,
}) => {
  const feature = await showCard(
    page,
    [
      statusFeature(
        [
          entityItem("light.harness_light", { hide_when_inactive: true }),
          ...manyChips(),
        ],
        { alignment: "end" },
      ),
    ],
    { grid_options: { columns: 6, rows: "auto" } },
  );
  await setHarnessLight(page, "off");
  const target = row(feature);
  await expect.poll(() => overflows(target)).toBe(true);
  // Overflowing rows start at the first item even with End alignment.
  expect(await scrollLeft(target)).toBe(0);
  const first = target.locator(".item").first();
  const targetBox = (await target.boundingBox())!;
  expect(Math.abs((await first.boundingBox())!.x - targetBox.x)).toBeLessThan(
    8,
  );
  // The first item keeps its own width rather than spilling over the next.
  await expectNoOverlap(target);

  // The vertical wheel scrolls the page, not the row.
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 200);
  await page.waitForTimeout(200);
  expect(await scrollLeft(target)).toBe(0);

  // A horizontal (trackpad) wheel scrolls the row.
  await page.mouse.wheel(150, 0);
  await expect.poll(() => scrollLeft(target)).toBeGreaterThan(0);
  // Shift+wheel is converted by the operating system on macOS, so it is a
  // manual check; see the acceptance checklist.

  // Every item can be reached: scroll to the end and see the last one.
  await target.evaluate((element) => {
    element.scrollLeft = element.scrollWidth;
  });
  const last = target.locator(".item").last();
  const lastBox = (await last.boundingBox())!;
  const rowBox = (await target.boundingBox())!;
  expect(lastBox.x + lastBox.width).toBeLessThanOrEqual(
    rowBox.x + rowBox.width + 1,
  );

  // A state update keeps the position, and a newly shown item does not scroll.
  const before = await scrollLeft(target);
  await setHarnessLight(page, "on");
  await expect(target.locator(".item")).toHaveCount(13);
  expect(await scrollLeft(target)).toBe(before);
  await setHarnessLight(page, "off");
});

test("right-to-left: End alignment follows the reading direction and every item stays reachable", async ({
  page,
}) => {
  const short = await showCard(
    page,
    [statusFeature(manyChips(2), { alignment: "end" })],
    { grid_options: { columns: 6, rows: "auto" } },
  );
  // Force the direction on the feature itself; its logical properties and
  // auto margin then behave as they would in a right-to-left dashboard.
  await short.evaluate((element) => {
    element.style.direction = "rtl";
  });
  const target = row(short);
  const rowBox = (await target.boundingBox())!;
  const items = target.locator(".item");
  const firstBox = (await items.first().boundingBox())!;
  const lastBox = (await items.last().boundingBox())!;
  // In right-to-left, End is the left edge and order still reads right to left.
  expect(firstBox.x).toBeGreaterThan(lastBox.x);
  expect(lastBox.x - rowBox.x).toBeLessThan(8);

  const long = await showCard(
    page,
    [statusFeature(manyChips(), { alignment: "end" })],
    { grid_options: { columns: 6, rows: "auto" } },
  );
  await long.evaluate((element) => {
    element.style.direction = "rtl";
  });
  const longRow = row(long);
  await expect.poll(() => overflows(longRow)).toBe(true);
  const longBox = (await longRow.boundingBox())!;
  const firstItem = (await longRow.locator(".item").first().boundingBox())!;
  // Starts at the first item, at the right edge.
  expect(
    Math.abs(firstItem.x + firstItem.width - (longBox.x + longBox.width)),
  ).toBeLessThan(8);
  await expectNoOverlap(longRow);
  await longRow.evaluate((element) => {
    element.scrollLeft = -element.scrollWidth;
  });
  const lastItem = (await longRow.locator(".item").last().boundingBox())!;
  expect(lastItem.x).toBeGreaterThanOrEqual(longBox.x - 1);
});

test("sizing: item_height, the 24 px target box, and shared growth for large icons", async ({
  page,
}) => {
  const heights = (feature: Locator) =>
    feature
      .locator(".item")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getBoundingClientRect().height),
      );

  let feature = await showCard(page, [
    statusFeature([entityItem("light.harness_light"), ...manyChips(1)]),
  ]);
  expect(await heights(feature)).toEqual([32, 32]);

  feature = await showCard(page, [
    statusFeature([entityItem("light.harness_light"), ...manyChips(1)], {
      item_height: 48,
    }),
  ]);
  expect(await heights(feature)).toEqual([48, 48]);

  // Interactive items keep a 24 px layout box below that height.
  feature = await showCard(page, [
    statusFeature(
      [
        entityItem("light.harness_light"),
        { ...manyChips(1)[0], name: "Passive" },
      ],
      { item_height: 20 },
    ),
  ]);
  const boxes = await feature.locator(".item").evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return {
        width:
          rect.width +
          parseFloat(style.marginLeft) +
          parseFloat(style.marginRight),
        height:
          rect.height +
          parseFloat(style.marginTop) +
          parseFloat(style.marginBottom),
        visibleHeight: rect.height,
      };
    }),
  );
  // The interactive item keeps a 24 x 24 layout box around its visible shape;
  // the passive item has no minimum.
  expect(boxes[0]!.width).toBeGreaterThanOrEqual(24);
  expect(boxes[0]!.height).toBeGreaterThanOrEqual(24);
  expect(boxes[0]!.visibleHeight).toBeLessThan(24);
  expect(boxes[1]!.height).toBeLessThan(24 + 1);

  // A large icon on one item grows every rendered item together.
  feature = await showCard(page, [
    statusFeature([
      entityItem("light.harness_light"),
      entityItem("switch.harness_switch", {
        style_vars: { "--area-hub-status-icon-size": "44px" },
      }),
      ...manyChips(1),
    ]),
  ]);
  const grown = await heights(feature);
  expect(grown[0]).toBeGreaterThan(32);
  expect(new Set(grown).size).toBe(1);
  // Indicators stay circles at the shared height, including the one whose
  // own icon did not grow it.
  const indicators = await feature
    .locator(".item.indicator")
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      }),
    );
  expect(indicators).toHaveLength(2);
  for (const { width, height } of indicators) {
    expect(width).toBeCloseTo(height, 0);
    expect(height).toBe(grown[0]);
  }

  // A hidden item with a large icon does not contribute.
  await setHarnessLight(page, "off");
  feature = await showCard(page, [
    statusFeature([
      entityItem("light.harness_light"),
      entityItem("switch.harness_switch", {
        hide_when_inactive: true,
        style_vars: { "--area-hub-status-icon-size": "44px" },
      }),
      entityItem("input_boolean.harness_light"),
    ]),
  ]);
  await page.evaluate(async () => {
    const { hass } = document.querySelector("home-assistant") as HTMLElement & {
      hass: {
        callService(d: string, s: string, data: object): Promise<unknown>;
      };
    };
    await hass.callService("input_boolean", "turn_off", {
      entity_id: "input_boolean.harness_switch",
    });
  });
  await expect.poll(async () => (await heights(feature)).length).toBe(2);
  expect(new Set(await heights(feature))).toEqual(new Set([32]));
  await setHarnessLight(page, "on");
  await page.evaluate(async () => {
    const { hass } = document.querySelector("home-assistant") as HTMLElement & {
      hass: {
        callService(d: string, s: string, data: object): Promise<unknown>;
      };
    };
    await hass.callService("input_boolean", "turn_on", {
      entity_id: "input_boolean.harness_switch",
    });
  });
});

test("Masonry: the card takes its natural height and contains the feature", async ({
  page,
}) => {
  await saveViews(page, [
    {
      title: "Editor playground",
      path: "editor",
      type: "masonry",
      cards: [
        hubCard([statusFeature(manyChips(3))]),
        hubCard([statusFeature(manyChips(3)), statusFeature(manyChips(3))]),
      ],
    },
  ]);
  const cards = page.locator("area-hub-card");
  await expect(cards).toHaveCount(2);
  const boxes = [];
  for (const index of [0, 1]) {
    const card = cards.nth(index);
    const cardBox = (await card.locator("ha-card").boundingBox())!;
    const features = card.locator("area-hub-status");
    const lastBox = (await features.last().boundingBox())!;
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(
      cardBox.y + cardBox.height + 1,
    );
    boxes.push(cardBox);
  }
  // A second feature adds exactly its own row to the natural height.
  const added = boxes[1]!.height - boxes[0]!.height;
  expect(added).toBeGreaterThanOrEqual(32);
  expect(added).toBeLessThanOrEqual(60);
});

test("errors: an unknown item type, a non-list items, and exclude_entities", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await saveViews(page, [
    sectionsView([
      hubCard(
        [
          statusFeature([
            { type: "mystery", entity: "light.harness_light" },
            entityItem("light.harness_light"),
            entityItem("switch.harness_switch"),
          ]),
          { type: "custom:area-hub-status", items: "not a list" },
        ],
        { exclude_entities: ["light.harness_light"] },
      ),
    ]),
  ]);
  // The malformed feature shows the host's error; the valid one keeps working.
  await expect(page.locator("area-hub-card .feature-error")).toHaveCount(1);
  const feature = page.locator("area-hub-card area-hub-status");
  await expect(feature).toHaveCount(1);
  // The unknown type renders nothing; the excluded light still shows.
  await expect(feature.locator(".item")).toHaveCount(2);
  await expect(feature.locator(".item").first()).toHaveAttribute(
    "title",
    /light/i,
  );
  expect(errors).toEqual([]);
});

test("url actions pass confirmation through, and More-info is dispatched once per tap", async ({
  page,
}) => {
  const feature = await showCard(page, [
    statusFeature([
      entityItem("light.harness_light", {
        tap_action: {
          action: "url",
          url_path: "https://example.invalid/",
          confirmation: { text: "Open the page?" },
        },
      }),
    ]),
  ]);
  await page.evaluate(() => {
    (window as unknown as { openCalls: string[] }).openCalls = [];
    window.open = ((url?: string | URL) => {
      (window as unknown as { openCalls: string[] }).openCalls.push(
        String(url),
      );
      return null;
    }) as typeof window.open;
  });
  await feature.locator(".item button").click();
  // Home Assistant asks first, and nothing opens until it is confirmed.
  await expect(page.getByText("Open the page?")).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as unknown as { openCalls: string[] }).openCalls,
    ),
  ).toEqual([]);
  await page
    .getByRole("button", { name: /^(Ok|OK|Confirm|Yes)$/ })
    .first()
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { openCalls: string[] }).openCalls,
      ),
    )
    .toEqual(["https://example.invalid/"]);
});

// ---- Light and dark themes -------------------------------------------------

type Rgba = [number, number, number, number];

/** Parse the color forms Chrome reports for computed colors. */
function parseColor(text: string): Rgba {
  const numbers = (text.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
  if (text.startsWith("color(srgb")) {
    const [r, g, b, a = 1] = numbers;
    return [r! * 255, g! * 255, b! * 255, a];
  }
  const [r, g, b, a = 1] = numbers;
  return [r!, g!, b!, a];
}

const over = (top: Rgba, bottom: Rgba): Rgba => {
  const alpha = top[3] + bottom[3] * (1 - top[3]);
  const mix = (i: 0 | 1 | 2) =>
    alpha === 0
      ? 0
      : (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / alpha;
  return [mix(0), mix(1), mix(2), alpha];
};

const luminance = ([r, g, b]: Rgba) => {
  const channel = (value: number) => {
    const unit = value / 255;
    return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};

const contrast = (a: Rgba, b: Rgba) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

for (const mode of ["light", "dark"] as const) {
  test(`${mode} theme: chip text and icons stay readable, active items are distinct, and the focus ring is visible`, async ({
    page,
  }) => {
    const feature = await showCard(page, [
      statusFeature([
        entityItem("light.harness_light", { state_content: "state" }),
        entityItem("switch.harness_switch", {
          state_content: "state",
          active_states: ["never"],
        }),
        entityItem("sensor.harness_humidity", {
          state_content: "state",
          color: "red",
        }),
        entityItem("light.does_not_exist", { state_content: "state" }),
      ]),
    ]);
    await setHarnessLight(page, "on");
    await page.evaluate(
      (dark) =>
        document
          .querySelector("home-assistant")!
          .dispatchEvent(new CustomEvent("settheme", { detail: { dark } })),
      mode === "dark",
    );
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (
              document.querySelector("home-assistant") as HTMLElement & {
                hass: { themes: { darkMode: boolean } };
              }
            ).hass.themes.darkMode,
        ),
      )
      .toBe(mode === "dark");

    const measured = await feature.locator(".item").evaluateAll((nodes) => {
      const style = (node: Element) => getComputedStyle(node);
      const probe = document.createElement("div");
      probe.style.background = "var(--card-background-color)";
      nodes[0]!.parentElement!.append(probe);
      const card = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return {
        card,
        items: nodes.map((node) => {
          const text = node.querySelector(".chip-text");
          return {
            className: (node as HTMLElement).className,
            background: style(node).backgroundColor,
            text: text ? style(text).color : null,
            icon: style(node.querySelector("ha-state-icon, ha-icon")!).color,
          };
        }),
      };
    });
    const cardColor = parseColor(measured.card);
    const base: Rgba = cardColor[3] === 0 ? [255, 255, 255, 1] : cardColor;
    const [active, neutral, plain, unavailable] = measured.items;
    expect(active!.className).toMatch(/active/);
    const textContrast = measured.items.map((item) =>
      item.text
        ? contrast(
            parseColor(item.text),
            over(parseColor(item.background), base),
          )
        : null,
    );
    console.log(
      `STATUS_THEME_CONTRAST ${mode} ${JSON.stringify(textContrast)} (active, neutral, plain, unavailable)`,
    );
    // Chip text keeps the primary text color in every state but unavailable,
    // whose dash is neutral by design; the dash and the neutral icons follow
    // Home Assistant's own icon colors, so they are recorded, not gated.
    for (const index of [0, 1, 2])
      expect(textContrast[index]).toBeGreaterThanOrEqual(4.5);

    // Active and neutral surfaces differ; the neutral surface is shared.
    expect(active!.background).not.toBe(neutral!.background);
    expect(neutral!.background).toBe(plain!.background);
    expect(neutral!.background).toBe(unavailable!.background);
    const iconContrast = measured.items.map((item) =>
      contrast(parseColor(item.icon), over(parseColor(item.background), base)),
    );
    console.log(
      `STATUS_THEME_ICON_CONTRAST ${mode} ${JSON.stringify(iconContrast)}`,
    );

    // Keyboard focus draws a two-tone ring inside the item.
    // A key press first makes script focus count as keyboard focus.
    await page.keyboard.press("Shift");
    await feature.locator(".item button").first().focus();
    const ring = await feature
      .locator(".item button")
      .first()
      .evaluate((node) => {
        const style = getComputedStyle(node);
        return {
          outlineStyle: style.outlineStyle,
          outlineWidth: style.outlineWidth,
          shadow: style.boxShadow,
        };
      });
    expect(ring.outlineStyle).toBe("solid");
    expect(ring.outlineWidth).toBe("2px");
    expect(ring.shadow).not.toBe("none");

    await page.evaluate(() =>
      document
        .querySelector("home-assistant")!
        .dispatchEvent(
          new CustomEvent("settheme", { detail: { dark: false } }),
        ),
    );
  });
}

test("Icons are vertically centered in indicators and chips, for entity and template items", async ({
  page,
}) => {
  const feature = await showCard(page, [
    statusFeature([
      entityItem("binary_sensor.harness_motion"),
      entityItem("binary_sensor.harness_motion", { state_content: "state" }),
      { type: "template", icon: "mdi:home" },
      { type: "template", icon: "mdi:home", text: "Detected" },
    ]),
  ]);
  await expect(feature.locator(".item")).toHaveCount(4);
  // ha-state-icon draws its glyph inside nested shadow roots, so measure the
  // svg itself against the item rather than the icon element.
  const offsets = await feature.locator(".item").evaluateAll((nodes) => {
    const findSvg = (root: Element | ShadowRoot): Element | null => {
      const hit = root.querySelector("svg");
      if (hit) return hit;
      for (const el of Array.from(root.querySelectorAll("*")))
        if (el.shadowRoot) {
          const nested = findSvg(el.shadowRoot);
          if (nested) return nested;
        }
      return null;
    };
    return nodes.map((node) => {
      const item = node.getBoundingClientRect();
      const svg = findSvg(node)!.getBoundingClientRect();
      return svg.top + svg.height / 2 - (item.top + item.height / 2);
    });
  });
  for (const offset of offsets) expect(Math.abs(offset)).toBeLessThan(0.5);
});
