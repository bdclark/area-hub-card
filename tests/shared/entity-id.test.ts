import { describe, expect, it } from "vitest";
import { isValidEntityId } from "../../src/shared/entity-id";

describe("isValidEntityId", () => {
  it("accepts a domain and object ID", () => {
    expect(isValidEntityId("light.kitchen_1")).toBe(true);
    expect(isValidEntityId("sensor.A_b")).toBe(true);
  });

  it.each([
    "light",
    "light.",
    ".kitchen",
    "light.kitchen.extra",
    "light.kitchen ",
    "light.kitchen-1",
    "{{ entity }}",
    "",
    1,
    null,
    undefined,
    {},
    ["light.kitchen"],
  ])("rejects %j", (value) => {
    expect(isValidEntityId(value)).toBe(false);
  });
});
