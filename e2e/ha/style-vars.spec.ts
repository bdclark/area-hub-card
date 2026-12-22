import { expect, type Page } from "@playwright/test";
import { test } from "./test-session.ts";
import { readSession } from "../../dev/ha/session.ts";

type IconStylingCard = HTMLElement & {
  hass: unknown;
  setConfig(config: unknown): void;
  updateComplete: Promise<boolean>;
};

async function configureIcon(
  page: Page,
  options: {
    active?: boolean;
    presentation?: "plain" | "tinted";
    styleVars?: Record<string, string>;
  } = {},
) {
  await page.evaluate(async ({ active, presentation, styleVars }) => {
    const root = document.querySelector("home-assistant") as HTMLElement & {
      hass: { states: Record<string, unknown> };
    };
    const card = document.querySelector<IconStylingCard>("#icon-styling")!;
    card.setConfig({
      area: "kitchen",
      icon_state_source: "entity",
      icon_state_entity: "input_boolean.icon_styling",
      icon_color: "#336699",
      icon_presentation: presentation ?? "tinted",
      icon_tap_action: { action: "navigate", navigation_path: "/" },
      tap_action: { action: "navigate", navigation_path: "/" },
      style_vars: styleVars ?? {},
    });
    card.hass = {
      ...root.hass,
      states: {
        ...root.hass.states,
        "input_boolean.icon_styling": {
          entity_id: "input_boolean.icon_styling",
          state: active === false ? "off" : "on",
          attributes: {},
        },
      },
    };
    await card.updateComplete;
  }, options);
}

test("icon styling keeps defaults and supports inherited and per-card radius and tint overrides", async ({
  page,
}) => {
  const session = readSession();
  await page.goto(`${session.url}/${session.lab}/per-card-styling`);
  await expect(page.locator("area-hub-card .primary").first()).toBeVisible();
  await page.evaluate(() => {
    const host = document.createElement("div");
    host.id = "icon-styling-theme";
    host.style.setProperty("--ha-border-radius-md", "8px");
    const card = document.createElement("area-hub-card");
    card.id = "icon-styling";
    host.append(card);
    document.body.append(host);
  });
  const icon = page.locator("#icon-styling .icon-target");
  const body = page.locator("#icon-styling .body-target");
  const tint = (percent: number) =>
    page.evaluate((value) => {
      const probe = document.createElement("div");
      probe.style.backgroundColor = `color-mix(in srgb, #336699 ${value}%, transparent)`;
      document.body.append(probe);
      const color = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return color;
    }, percent);

  await configureIcon(page);
  await expect(icon).toHaveCSS("border-radius", "8px");
  await expect(icon).toHaveCSS("background-color", await tint(20));
  await expect(icon).toHaveCSS("width", "36px");
  await expect(icon).toHaveCSS("height", "36px");

  await page.locator("#icon-styling-theme").evaluate((host) => {
    host.style.setProperty(
      "--area-hub-card-icon-container-border-radius",
      "50%",
    );
    host.style.setProperty("--area-hub-card-active-background-opacity", "0.35");
  });
  await expect(icon).toHaveCSS("border-radius", "50%");
  await expect(icon).toHaveCSS("background-color", await tint(35));
  await icon.focus();
  await expect(icon).toBeFocused();
  expect(
    await icon.evaluate((element) => element.matches(":focus-visible")),
  ).toBe(true);
  await expect(icon).toHaveCSS("border-radius", "50%");
  await body.focus();
  await expect(body).toHaveCSS("border-radius", "8px");

  for (const opacity of ["0", "0.6", "1"]) {
    await configureIcon(page, {
      styleVars: {
        "--area-hub-card-icon-container-border-radius": "999px",
        "--area-hub-card-active-background-opacity": opacity,
      },
    });
    await expect(icon).toHaveCSS("border-radius", "999px");
    await expect(icon).toHaveCSS(
      "background-color",
      await tint(Number(opacity) * 100),
    );
    await expect(icon).toHaveCSS("color", "rgb(51, 102, 153)");
    await expect(icon).toHaveCSS("width", "36px");
    await expect(icon).toHaveCSS("height", "36px");
  }

  await configureIcon(page, {
    styleVars: {
      "--area-hub-card-icon-container-border-radius": "red",
      "--area-hub-card-active-background-opacity": "2",
    },
  });
  await expect(icon).toHaveCSS("border-radius", "50%");
  await expect(icon).toHaveCSS("background-color", await tint(35));
  await configureIcon(page);
  await expect(icon).toHaveCSS("background-color", await tint(35));

  await configureIcon(page, { active: false });
  await expect(icon).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await configureIcon(page, { presentation: "plain" });
  await expect(icon).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  await page.locator("#icon-styling-theme").evaluate((host) => {
    host.style.removeProperty("--area-hub-card-icon-container-border-radius");
    host.style.removeProperty("--area-hub-card-active-background-opacity");
    host.style.removeProperty("--ha-border-radius-md");
  });
  await configureIcon(page);
  const fallbackRadius = await page
    .locator("#icon-styling-theme")
    .evaluate((host) => {
      const probe = document.createElement("div");
      probe.style.borderRadius = "var(--ha-border-radius-md, 4px)";
      host.append(probe);
      const radius = getComputedStyle(probe).borderRadius;
      probe.remove();
      return radius;
    });
  await expect(icon).toHaveCSS("border-radius", fallbackRadius);
  await expect(icon).toHaveCSS("background-color", await tint(20));
});

test("CSS templates preserve escapes and entities with the bundled renderer", async ({
  page,
}) => {
  const session = readSession();
  await page.goto(`${session.url}/${session.lab}/per-card-styling`);
  await expect(page.locator("area-hub-card .primary").first()).toBeVisible();
  const values = await page.evaluate(() => {
    const root = document.querySelector("home-assistant") as HTMLElement & {
      hass: unknown;
    };
    const card = document.createElement("area-hub-card") as HTMLElement & {
      hass: unknown;
      setConfig(config: unknown): void;
    };
    card.setConfig({
      area: "kitchen",
      style_vars: {
        "--glyph": String.raw`{{ '"\\e001"' }}`,
        "--literal": 'url("/local/a&amp;b.png"){{ "" }}',
        "--safe": String.raw`{{ 'url("/local/a&amp;b.png")' | safe }}`,
        "--area-hub-card-background": String.raw`{{ 'url("/local/a.png")' }}`,
      },
    });
    card.hass = root.hass;
    return Object.fromEntries(
      ["--glyph", "--literal", "--safe", "--area-hub-card-background"].map(
        (key) => [key, card.style.getPropertyValue(key)],
      ),
    );
  });
  expect(values).toEqual({
    "--glyph": String.raw`"\e001"`,
    "--literal": 'url("/local/a&amp;b.png")',
    "--safe": 'url("/local/a&amp;b.png")',
    "--area-hub-card-background": 'url("/local/a.png")',
  });
});
