import { expect } from "@playwright/test";
import { test } from "./test-session.ts";
import { readSession } from "../../dev/ha/session.ts";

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
