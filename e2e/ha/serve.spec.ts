import { expect, test } from "@playwright/test";
import { stat, utimes } from "node:fs/promises";
import { resolve, join } from "node:path";
import { dashboardUrl, readSession } from "../../dev/ha/session.ts";
import { openManualSession } from "../../dev/ha/serve.ts";
import { watchCard } from "../../dev/ha/watch.ts";
import { openCardEditor, saveName } from "./editor.ts";
import { resetEditor } from "./test-session.ts";

test("manual edits survive a rebuild and reload, and browser close signals completion", async () => {
  const session = readSession();
  const watcher = await watchCard(session);
  let manual: Awaited<ReturnType<typeof openManualSession>> | undefined;
  try {
    manual = await openManualSession(session);
    const { page } = manual;
    await resetEditor(page, session);
    // Serve uses normal HA animations, unlike the automated editor smoke test.
    expect(
      await page.evaluate(() => localStorage.getItem("disableViewTransition")),
    ).toBeNull();
    const original = await page.locator("area-hub-card .primary").innerText();
    await openCardEditor(page);
    await saveName(page, "Manual tinkering");
    await page.getByRole("button", { name: "Done", exact: true }).click();
    const resource = join(session.resourceDirectory, "area-hub-card.js");
    const source = resolve("src/area-hub-card.ts");
    const originalTimes = await stat(source);
    const before = (await stat(resource)).mtimeMs;
    try {
      await utimes(source, new Date(), new Date());
      await expect
        .poll(async () => (await stat(resource)).mtimeMs)
        .toBeGreaterThan(before);
    } finally {
      await watcher.close();
      await utimes(source, originalTimes.atime, originalTimes.mtime);
    }
    await page.reload();
    await expect(page.locator("area-hub-card .primary")).toHaveText(
      "Manual tinkering",
    );
    await page.goto(dashboardUrl(session));
    await openCardEditor(page);
    await saveName(page, original);
  } finally {
    await manual?.browser.close();
    await watcher.close();
  }
  await manual!.closed;
  expect(manual!.browser.isConnected()).toBe(false);
});
