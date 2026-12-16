import { test as base, expect, type Page } from "@playwright/test";
import {
  authenticate,
  dashboardUrl,
  readSession,
  type Session,
} from "../../dev/ha/session.ts";

export async function resetEditor(
  page: Page,
  session: Session,
  editorConfig = session.editorConfig,
) {
  await page.goto(dashboardUrl(session));
  await expect(page.locator("area-hub-card .primary").first()).toBeVisible();
  await page.evaluate(
    async ({ dashboard, editorConfig }) => {
      const root = document.querySelector("home-assistant") as HTMLElement & {
        hass: {
          callWS: (message: Record<string, unknown>) => Promise<unknown>;
        };
      };
      await root.hass.callWS({
        type: "lovelace/config/save",
        url_path: dashboard,
        config: editorConfig,
      });
    },
    { dashboard: session.dashboard, editorConfig },
  );
  await page.reload();
  await expect(page.locator("area-hub-card .primary")).toHaveText("Kitchen");
}

export const test = base.extend({
  page: async ({ page, context }, use) => {
    const session = readSession();
    await authenticate(context, session, true);
    await use(page);
  },
});
