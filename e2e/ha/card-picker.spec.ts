import { expect } from "@playwright/test";
import { test, resetEditor } from "./test-session.ts";
import { readSession } from "../../dev/ha/session.ts";

test("adds Area Hub Card through the picker and saves its selected area", async ({
  page,
}) => {
  const session = readSession();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  await resetEditor(page, session);
  await expect(page.locator("area-hub-card")).toHaveCount(1);
  // HA's picker also previews energy cards, which reject if preferences are absent.
  await page.evaluate(async () => {
    const root = document.querySelector("home-assistant") as HTMLElement & {
      hass: { callWS: (message: Record<string, unknown>) => Promise<unknown> };
    };
    await root.hass.callWS({
      type: "energy/save_prefs",
      energy_sources: [],
      device_consumption: [],
    });
  });
  await page.getByRole("button", { name: "Add card", exact: true }).click();
  await page.getByRole("tab", { name: "By card", exact: true }).click();
  await page
    .getByPlaceholder("Search cards", { exact: true })
    .fill("Area Hub Card");
  // Native picker previews have a pointer overlay; the tile is the click target.
  await page
    .locator("hui-card-picker .card")
    .filter({ has: page.getByText("Area Hub Card", { exact: true }) })
    .click();
  const editor = page.locator("area-hub-card-editor");
  await expect(editor).toBeVisible();
  const area = editor.locator("ha-selector-area");
  await expect(area).toBeVisible();
  await area.locator("ha-picker-field").click();
  await page
    .getByRole("dialog", { name: "Area", exact: true })
    .getByText("Kitchen", { exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Area", exact: true }),
  ).toHaveCount(0);
  await expect(
    area.locator("ha-picker-field").getByText("Kitchen", { exact: true }),
  ).toBeVisible();
  const name = editor.getByRole("textbox", { name: "Name", exact: true });
  await name.fill("Added through picker");
  await name.press("Tab");
  await expect(
    page
      .locator("area-hub-card .primary")
      .filter({ hasText: "Added through picker" }),
  ).toHaveText("Added through picker");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("area-hub-card")).toHaveCount(2);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.reload();
  await expect(
    page
      .locator("area-hub-card .primary")
      .filter({ hasText: "Added through picker" }),
  ).toBeVisible();
  const saved = await page.evaluate(async (dashboard) => {
    const root = document.querySelector("home-assistant") as HTMLElement & {
      hass: { callWS: (message: Record<string, unknown>) => Promise<unknown> };
    };
    return root.hass.callWS({ type: "lovelace/config", url_path: dashboard });
  }, session.dashboard);
  expect(saved).toMatchObject({
    views: [
      {
        sections: [
          {
            cards: expect.arrayContaining([
              expect.objectContaining({
                type: "custom:area-hub-card",
                area: "kitchen",
                name: "Added through picker",
              }),
            ]),
          },
        ],
      },
    ],
  });
  expect(errors).toEqual([]);
});
