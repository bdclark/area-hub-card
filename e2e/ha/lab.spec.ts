import { expect } from "@playwright/test";
import { test } from "./test-session.ts";
import { readSession } from "../../dev/ha/session.ts";

const views = [
  "feature-host",
  "feature-layout",
  "masonry",
  "area-identity",
  "sensor-summary",
  "icon-state",
  "actions",
  "alert-badge",
  "per-card-styling",
  "sections-acceptance",
  "compact-sizing",
];

test("all migrated lab views load with registered fixtures and native features", async ({
  page,
}) => {
  const session = readSession();
  for (const path of views) {
    await page.goto(`${session.url}/${session.lab}/${path}`);
    await expect(
      page.locator("area-hub-card .primary").first(),
      path,
    ).toBeVisible();
  }
  await page.goto(`${session.url}/${session.lab}/sensor-summary`);
  await expect(page.locator("area-hub-card .secondary").first()).toContainText(
    "21",
  );
  await page.goto(`${session.url}/${session.lab}/feature-layout`);
  const allControls = page
    .locator("area-hub-card")
    .filter({ hasText: "Bottom all controls" });
  await expect(
    allControls.locator("hui-area-controls-card-feature"),
  ).toBeVisible();
});

test("the migrated visual verification panel passes its full and narrow matrices", async ({
  page,
}) => {
  const session = readSession();
  await page.goto(`${session.url}/${session.lab}/visual-acceptance`);
  const panel = page.locator("area-hub-verification");
  await expect(panel.locator("area-hub-card").first()).toBeVisible();
  for (const width of ["100%", "240px"]) {
    await panel.locator("#width").selectOption(width);
    await panel
      .getByRole("button", { name: "Run computed checks", exact: true })
      .click();
    await expect(
      panel.getByRole("button", { name: "Run computed checks", exact: true }),
    ).toBeEnabled({ timeout: 90_000 });
    // The button is enabled only after the completed report and restoration.
    // Assert that result immediately; a FAIL line will not improve with retries.
    const report = await panel.getByRole("status").innerText();
    expect(
      report.split("\n").filter((line) => line.startsWith("FAIL")),
    ).toEqual([]);
    expect(report.split("\n")[0]).toBe("104/104 checks passed");
  }
});
