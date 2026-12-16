import { expect } from "@playwright/test";
import { test, resetEditor } from "./test-session.ts";
import { readSession } from "../../dev/ha/session.ts";
import {
  expectFixtureState,
  featureDashboard,
  setFixtureState,
} from "./feature-fixtures.ts";

for (const position of ["bottom", "inline"]) {
  test(`${position} native and custom controls operate real entities and follow state updates`, async ({
    page,
  }) => {
    const session = readSession();
    const { dashboard } = featureDashboard(session, position);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await resetEditor(page, session, dashboard);
    await page.getByRole("button", { name: "Done", exact: true }).click();
    const url = page.url();
    const card = page.locator("area-hub-card");
    const native = card.locator("hui-area-controls-card-feature");
    const nativeButtons = native.locator("ha-control-button");
    const custom = card.locator("custom-feature-button");
    await expect(custom).toHaveCount(2);
    try {
      await setFixtureState(page, "off");
      await expect(custom.nth(0).locator(".label")).toHaveText("Light off");
      await expect(custom.nth(1).locator(".label")).toHaveText("Switch off");
      await expect(card.locator(".icon-target")).not.toHaveClass(/active/);
      await expect(nativeButtons.nth(0)).not.toHaveClass(/active/);
      await expect(nativeButtons.nth(1)).not.toHaveClass(/active/);

      // Real pointer input reaches the native and third-party service handlers.
      await nativeButtons.nth(0).click();
      await expectFixtureState(page, "light.harness_light", "on");
      await expect(custom.nth(0).locator(".label")).toHaveText("Light on");
      await expect(card.locator(".icon-target")).toHaveClass(/active/);
      await expect(nativeButtons.nth(0)).toHaveClass(/active/);
      await nativeButtons.nth(1).click();
      await expectFixtureState(page, "switch.harness_switch", "on");
      await expect(custom.nth(1).locator(".label")).toHaveText("Switch on");
      await expect(nativeButtons.nth(1)).toHaveClass(/active/);

      for (const [index, domain] of ["light", "switch"].entries()) {
        await custom.nth(index).locator("button").click();
        await expectFixtureState(page, `${domain}.harness_${domain}`, "off");
      }
      await expect(custom.nth(0).locator(".label")).toHaveText("Light off");
      await expect(custom.nth(1).locator(".label")).toHaveText("Switch off");
      await expect(card.locator(".icon-target")).not.toHaveClass(/active/);
      await expect(nativeButtons.nth(0)).not.toHaveClass(/active/);
      await expect(nativeButtons.nth(1)).not.toHaveClass(/active/);

      // Changes originating outside the feature must also reach both rows.
      await setFixtureState(page, "on");
      await expect(custom.nth(0).locator(".label")).toHaveText("Light on");
      await expect(custom.nth(1).locator(".label")).toHaveText("Switch on");
      await expect(card.locator(".icon-target")).toHaveClass(/active/);
      await expect(nativeButtons.nth(0)).toHaveClass(/active/);
      await expect(nativeButtons.nth(1)).toHaveClass(/active/);
      expect(page.url()).toBe(url);
      expect(errors).toEqual([]);
    } finally {
      await setFixtureState(page, "on");
    }
  });
}
