import { describe, expect, it, vi } from "vitest";
import { formSchema } from "../../../src/card/editor/editor-form";

function classOptions(
  field: "sensor_classes" | "alert_classes",
  localize: ((key: string) => unknown) | undefined,
) {
  const schema = formSchema(
    { area: "kitchen" },
    new Set(),
    ["temperature", "custom"],
    ["door"],
    undefined,
    localize,
  );
  const selector = schema.find((entry) => entry.name === field)?.selector as {
    select: { options: { value: string; label: string }[] };
  };
  return selector.select.options;
}

describe("class option labels", () => {
  it("uses Home Assistant's translated class names for each domain", () => {
    const localize = vi.fn((key: string) =>
      key === "component.sensor.entity_component.temperature.name"
        ? "Temperature"
        : key === "component.binary_sensor.entity_component.door.name"
          ? "Door"
          : "",
    );
    expect(classOptions("sensor_classes", localize)).toEqual([
      { value: "temperature", label: "Temperature" },
      { value: "custom", label: "custom" },
    ]);
    expect(classOptions("alert_classes", localize)).toEqual([
      { value: "door", label: "Door" },
    ]);
  });

  it("falls back to the class name when the lookup is missing, throws, or returns no text", () => {
    const lookups: (((key: string) => unknown) | undefined)[] = [
      undefined,
      () => {
        throw new Error("frontend error");
      },
      () => "  ",
      () => ({ text: "Temperature" }),
    ];
    for (const localize of lookups)
      expect(classOptions("sensor_classes", localize)).toEqual([
        { value: "temperature", label: "temperature" },
        { value: "custom", label: "custom" },
      ]);
  });
});
