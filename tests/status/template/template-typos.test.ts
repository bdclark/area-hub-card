// @vitest-environment jsdom
import { afterAll, describe, expect, it, vi } from "vitest";

vi.unmock("../../../src/shared/template-render");
vi.unmock("ha-nunjucks");
// The real package polls for a connected Home Assistant root; these tests use
// its environment directly, as the renderer suite does.
vi.hoisted(() => vi.useFakeTimers());

import { parseStatusConfig } from "../../../src/status/config";
import { resolveRow } from "../../../src/status/item-view";
import { makeHass, stateObject } from "../../shared/hass-fixture";

afterAll(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

const hass = {
  ...makeHass([
    stateObject("sensor.temp", "30", { entity_name: "Temp" }),
    stateObject("sensor.other", "1"),
  ]),
};

function resolve(item: Record<string, unknown>) {
  return resolveRow(
    parseStatusConfig({
      type: "custom:area-hub-status",
      items: [{ type: "template", entity: "sensor.temp", ...item }],
    }),
    hass,
    {},
  );
}

// Three kinds of typo behave differently in ha-nunjucks. An upgrade that
// changes any of them changes what users see, so each is pinned here.
describe("template typos with the real engine", () => {
  it("reads the entity variable and state helpers", () => {
    const view = resolve({
      text: "{{ states(entity) | float(0) }}",
      active: "{{ states(entity) | float(0) > 26 }}",
    });
    expect(view.items[0]).toMatchObject({
      chipText: "30",
      appearance: "active",
    });
    expect(view.problems).toEqual([]);
  });

  it("treats a misspelled function name as a render error with a warning", () => {
    const view = resolve({ text: "{{ stats('sensor.temp') }}", icon: "mdi:x" });
    expect(view.items[0]).toMatchObject({ chipText: "—", icon: "mdi:x" });
    expect(view.problems.map((p) => [p.level, p.path])).toEqual([
      ["warning", "items[0].text"],
    ]);
  });

  it("treats a misspelled filter name as a render error with a warning", () => {
    const view = resolve({ active: "{{ states(entity) | flaot > 26 }}" });
    expect(view.items[0]?.appearance).toBe("inactive");
    expect(view.problems.map((p) => p.path)).toEqual(["items[0].active"]);
  });

  it("renders a misspelled variable as empty with no warning", () => {
    const view = resolve({
      text: "{{ states(entty) }}",
      name: "{{ entty }}",
    });
    // Empty text keeps the chip with a dash; the empty name uses the default.
    expect(view.items[0]).toMatchObject({
      chipText: "—",
      label: "Kitchen Temp",
    });
    expect(view.problems).toEqual([]);
  });

  it("lets a filter turn the empty value into a quietly wrong result", () => {
    const view = resolve({ active: "{{ states(entty) | float(0) > 26 }}" });
    expect(view.items[0]?.appearance).toBe("inactive");
    expect(view.problems).toEqual([]);
  });

  it("does not escape HTML characters in rendered text", () => {
    const view = resolve({ name: '{{ "Tom & Jerry\'s" }}' });
    expect(view.items[0]?.label).toBe("Tom & Jerry's");
  });
});
