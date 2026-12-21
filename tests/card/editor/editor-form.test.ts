import { describe, expect, it, vi } from "vitest";
import { formLayout, formSchema } from "../../../src/card/editor/editor-form";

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

describe("form layout", () => {
  const fields = formSchema(
    { area: "kitchen" },
    new Set(),
    [],
    [],
    undefined,
    undefined,
  );
  const names = (entries: { name: string }[]) =>
    entries.map((entry) => entry.name);

  it("groups tap actions into a flattened Interactions section", () => {
    const { main } = formLayout(fields);
    const group = main.at(-1);
    expect(group).toMatchObject({
      type: "expandable",
      title: "Interactions",
      icon: "mdi:gesture-tap",
      flatten: true,
    });
    expect(names((group as { schema: { name: string }[] }).schema)).toEqual([
      "tap_action",
      "icon_tap_action",
    ]);
    expect(names(main.slice(0, -1))).not.toContain("tap_action");
  });

  it("moves features position out of the main form, keeping other order", () => {
    const { main, features } = formLayout(fields);
    expect(names(features)).toEqual(["features_position"]);
    expect(names(main)).not.toContain("features_position");
    expect(names(main).slice(0, 3)).toEqual(["area", "name", "icon"]);
  });

  it("omits the Interactions group when none of its fields are available", () => {
    const { main } = formLayout(
      fields.filter((f) => !["tap_action", "icon_tap_action"].includes(f.name)),
    );
    expect(main.some((entry) => "type" in entry)).toBe(false);
  });

  it("keeps the group with only the available interaction field", () => {
    const { main } = formLayout(fields.filter((f) => f.name !== "tap_action"));
    expect(
      names((main.at(-1) as { schema: { name: string }[] }).schema),
    ).toEqual(["icon_tap_action"]);
  });

  it("leaves features empty when features position is unavailable", () => {
    expect(
      formLayout(fields.filter((f) => f.name !== "features_position")).features,
    ).toEqual([]);
  });
});
