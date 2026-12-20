import { describe, expect, it } from "vitest";
import { configValuesEqual } from "../../src/shared/config-equality";

describe("configValuesEqual", () => {
  it("ignores object key order", () => {
    expect(configValuesEqual({ a: 1, b: [2] }, { b: [2], a: 1 })).toBe(true);
  });

  it("keeps list order significant", () => {
    expect(configValuesEqual([1, 2], [2, 1])).toBe(false);
  });

  it("distinguishes an omitted key from one set to undefined", () => {
    expect(configValuesEqual({ a: undefined }, {})).toBe(false);
    expect(configValuesEqual({}, { a: undefined })).toBe(false);
  });

  it("compares nested objects and lists deeply", () => {
    const left = {
      items: [{ type: "entity", tap_action: { action: "none" } }],
    };
    const right = {
      items: [{ tap_action: { action: "none" }, type: "entity" }],
    };
    expect(configValuesEqual(left, right)).toBe(true);
    expect(
      configValuesEqual(left, { items: [{ type: "entity", tap_action: {} }] }),
    ).toBe(false);
  });

  it("does not treat a list and an object with index keys as equal", () => {
    expect(configValuesEqual(["a"], { 0: "a" })).toBe(false);
  });

  it("treats NaN as equal to itself, as Object.is does", () => {
    expect(configValuesEqual(Number.NaN, Number.NaN)).toBe(true);
  });
});
