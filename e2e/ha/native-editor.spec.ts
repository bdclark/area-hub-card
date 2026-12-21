import { expect } from "@playwright/test";
import { test, resetEditor } from "./test-session.ts";
import { readSession } from "../../dev/ha/session.ts";
import { expandFeatures, openCardEditor, saveName } from "./editor.ts";

test("boots real HA and round-trips through the native feature editor", async ({
  page,
}, testInfo) => {
  let phase = "initialize editor dashboard";
  const errors: {
    phase: string;
    message: string;
    stack: string | undefined;
  }[] = [];
  page.on("pageerror", (error) => {
    errors.push({ phase, message: error.message, stack: error.stack });
    console.error(
      `Uncaught browser error during ${phase}:\n${error.stack ?? error.message}`,
    );
  });
  try {
    await resetEditor(page, readSession());
    phase = "verify initial card";
    expect(new URL(page.url()).hostname).toBe("127.0.0.1");
    const card = page.locator("area-hub-card");
    await expect(card.getByText("Kitchen", { exact: true })).toBeVisible();
    await expect(card.locator(".secondary")).toHaveText(/^21(?:\.0)? °C$/);
    await expect(card.locator(".icon-target")).toHaveClass(/active/);
    await expect(card.locator("service-call")).toBeVisible();
    phase = "open card editor";
    const editor = await openCardEditor(page);
    await expect(
      editor
        .getByText("Lighting switch", { exact: true })
        .filter({ visible: true }),
    ).toBeVisible();
    await expect(
      editor
        .getByText("Custom features row", { exact: true })
        .filter({ visible: true }),
    ).toBeVisible();
    phase = "open native feature editor";
    await editor
      .getByRole("button", { name: "Edit feature", exact: true })
      .first()
      .click();
    await expect(
      page.getByText("Feature editor", { exact: true }),
    ).toBeVisible();
    await expect(
      page.locator("hui-area-controls-card-feature-editor"),
    ).toBeVisible();
    phase = "return from native feature editor";
    await page.getByRole("button", { name: "Back", exact: true }).click();
    // Home Assistant recreates the editor, so the panel is collapsed again.
    await expandFeatures(editor);
    phase = "save card changes";
    await saveName(page, "Edited kitchen");
    phase = "finish dashboard editing";
    await page.getByRole("button", { name: "Done", exact: true }).click();
    phase = "reload saved dashboard";
    await page.reload();
    await expect(page.locator("area-hub-card .primary")).toHaveText(
      "Edited kitchen",
    );
    expect(
      await page.evaluate(
        async () => (await navigator.serviceWorker.getRegistrations()).length,
      ),
    ).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    if (errors.length) {
      await testInfo.attach("browser-errors", {
        body: JSON.stringify(errors, null, 2),
        contentType: "application/json",
      });
    }
  }
});
