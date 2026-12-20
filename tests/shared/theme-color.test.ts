// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  resolveThemeColor,
  themeColorNames,
} from "../../src/shared/theme-color";

beforeEach(() => {
  vi.stubGlobal("CSS", {
    supports: vi.fn(
      (property: string, value: string) =>
        property === "color" &&
        (/^#[0-9a-f]{3,8}$/i.test(value) ||
          /^rgb\(/.test(value) ||
          value === "rebeccapurple" ||
          value.includes("var(")),
    ),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("lists Home Assistant's 25 theme color names", () => {
  expect(themeColorNames.size).toBe(25);
  expect(themeColorNames.has("deep-orange")).toBe(true);
  expect(themeColorNames.has("disabled")).toBe(false);
});

it("maps theme names, including the YAML-only ones, to theme variables", () => {
  expect(resolveThemeColor("red")).toBe("var(--red-color)");
  expect(resolveThemeColor("blue-grey")).toBe("var(--blue-grey-color)");
  expect(resolveThemeColor("primary-text")).toBe("var(--primary-text-color)");
  expect(resolveThemeColor("secondary-text")).toBe(
    "var(--secondary-text-color)",
  );
  expect(resolveThemeColor("disabled")).toBe("var(--disabled-color)");
});

it("passes through other values the browser accepts", () => {
  expect(resolveThemeColor("#0af")).toBe("#0af");
  expect(resolveThemeColor("rgb(1, 2, 3)")).toBe("rgb(1, 2, 3)");
  expect(resolveThemeColor("rebeccapurple")).toBe("rebeccapurple");
  expect(resolveThemeColor("var(--my-color)")).toBe("var(--my-color)");
});

it.each(["state", "none", "", "   ", "not a color", true, false, 5, null])(
  "rejects %j so the caller can warn and use its default",
  (value) => {
    expect(resolveThemeColor(value)).toBeUndefined();
  },
);
