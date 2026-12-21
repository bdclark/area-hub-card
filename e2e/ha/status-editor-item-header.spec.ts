import { expect } from "@playwright/test";
import { test } from "./test-session.ts";
import { expectItem, openEditor } from "./status-editor-helpers.ts";

const item = { type: "entity", entity: "light.harness_light", mystery: 1 };

test("item header: documentation link and a code editor for the open item", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { editor } = await openEditor(page, [item]);

  await expect(
    editor.getByRole("link", { name: "Documentation" }),
  ).toHaveAttribute("href", /configuration\.md#entity-items$/);

  await editor.getByRole("button", { name: "Show code editor" }).click();
  const code = editor.locator("ha-yaml-editor .cm-content");
  await expect(code).toContainText("light.harness_light");
  await expect(editor.locator("ha-selector-entity")).toHaveCount(0);

  // A flow mapping avoids the code editor's auto-indent while typing.
  await code.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(
    "{type: entity, entity: light.harness_light, name: Edited, mystery: 1}",
  );
  await expectItem(page, { ...item, name: "Edited" });

  // Text that is not a mapping is reported and never saved.
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("just text");
  await expect(editor.getByRole("alert")).toContainText("must be a mapping");
  await expectItem(page, { ...item, name: "Edited" });

  await editor.getByRole("button", { name: "Show visual editor" }).click();
  await expect(editor.locator("ha-selector-entity")).toBeVisible();
  expect(errors).toEqual([]);
});
