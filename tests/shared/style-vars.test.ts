// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  prepareStyleVars,
  type StyleVarSchema,
} from "../../src/shared/style-vars";
import { renderTemplateValue } from "../../src/shared/template-render";

const schema: StyleVarSchema = {
  known: {
    "--x-color": { property: "color" },
    "--x-opacity": {
      validate: (value) =>
        /^(?:0|1|0?\.\d+)$/.test(value)
          ? undefined
          : "value must be a number from 0 through 1",
    },
  },
  rejected: { "--x-height": "not allowed at this level" },
};

beforeEach(() => {
  vi.stubGlobal("CSS", {
    supports: vi.fn((property: string, value: string) => {
      if (property.startsWith("--")) return true;
      return property === "color" && value === "red";
    }),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(renderTemplateValue).mockReset();
});

it("checks known variables, rejects listed keys and passes others through", () => {
  const { values, warnings } = prepareStyleVars(
    {
      "--x-color": "red",
      "--x-opacity": "0.5",
      "--x-height": "10px",
      "--other": "anything",
    },
    schema,
    "items[2].style_vars",
  ).resolve({});
  expect([...values]).toEqual([
    ["--x-color", "red"],
    ["--x-opacity", "0.5"],
    ["--other", "anything"],
  ]);
  expect(warnings).toEqual([
    'items[2].style_vars["--x-height"]: not allowed at this level',
  ]);
});

it("applies the extra check to static and templated values", () => {
  vi.mocked(renderTemplateValue).mockReturnValue("2");
  const { values, warnings } = prepareStyleVars(
    { "--x-opacity": "{{ 2 }}", "--x-color": "blue" },
    schema,
  ).resolve({});
  expect(values.size).toBe(0);
  expect(warnings).toEqual([
    'style_vars["--x-opacity"]: value must be a number from 0 through 1',
    'style_vars["--x-color"]: rendered value is invalid for color',
  ]);
});

it("rejects a boolean for a variable without a CSS property", () => {
  vi.mocked(renderTemplateValue).mockReturnValue(true);
  const { values, warnings } = prepareStyleVars(
    { "--x-opacity": "{{ true }}" },
    schema,
  ).resolve({});
  expect(values.size).toBe(0);
  expect(warnings).toHaveLength(1);
});

it("does not apply card variables when another schema is used", () => {
  const { values, warnings } = prepareStyleVars(
    { "--area-hub-card-primary-color": "16px" },
    schema,
  ).resolve({});
  expect(values.get("--area-hub-card-primary-color")).toBe("16px");
  expect(warnings).toEqual([]);
});
