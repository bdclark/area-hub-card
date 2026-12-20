import { describe, expect, it } from "vitest";
import {
  isItemVisible,
  parseCommonFields,
} from "../../src/status/common-fields";
import type { Condition } from "../../src/status/conditions";
import { parseStatusConfig } from "../../src/status/config";

const type = "custom:area-hub-status";
const hideIgnored = "is ignored because the item has no active rule";

describe("parseCommonFields", () => {
  it("warns that hide_when_inactive is ignored without a rule", () => {
    const common = parseCommonFields(
      { hide_when_inactive: true },
      "items[2]",
      undefined,
      false,
    );
    expect(common.hideWhenInactive).toBe(false);
    expect(common.hideProblems).toEqual([
      {
        level: "warning",
        path: "items[2].hide_when_inactive",
        message: hideIgnored,
      },
    ]);
  });

  it("keeps hide_when_inactive on a rule item without a warning", () => {
    const common = parseCommonFields(
      { hide_when_inactive: true },
      "items[0]",
      undefined,
      true,
    );
    expect(common.hideWhenInactive).toBe(true);
    expect(common.hideProblems).toEqual([]);
  });

  it("returns tap and visibility problems with their own paths", () => {
    const common = parseCommonFields(
      { tap_action: "nope", visibility: "nope" },
      "items[1]",
      "light.a",
      true,
    );
    expect(
      common.tapProblems.every((p) => p.path.startsWith("items[1].tap_action")),
    ).toBe(true);
    expect(common.tapProblems.length).toBeGreaterThan(0);
    expect(common.visibilityProblems.length).toBeGreaterThan(0);
    expect(
      common.visibilityProblems.every((p) =>
        p.path.startsWith("items[1].visibility"),
      ),
    ).toBe(true);
  });

  it("emits the same warning for both item types", () => {
    const parsed = parseStatusConfig({
      type,
      items: [
        { type: "entity", entity: "sensor.a", hide_when_inactive: true },
        { type: "template", hide_when_inactive: true },
      ],
    });
    const messages = parsed.items.map((item) =>
      item.problems.find((p) => p.path.endsWith("hide_when_inactive")),
    );
    expect(messages[0]).toEqual({
      level: "warning",
      path: "items[0].hide_when_inactive",
      message: hideIgnored,
    });
    expect(messages[1]).toEqual({
      level: "warning",
      path: "items[1].hide_when_inactive",
      message: hideIgnored,
    });
  });

  it("orders problems per item type", () => {
    const bad = {
      hide_when_inactive: true,
      tap_action: "nope",
      visibility: "nope",
    };
    const parsed = parseStatusConfig({
      type,
      items: [
        { type: "entity", entity: "sensor.a", icon: 5, ...bad },
        { type: "template", entity: "bad", ...bad },
      ],
    });
    const order = (index: number) => {
      const seen: string[] = [];
      for (const p of parsed.items[index]!.problems) {
        const field = p.path.split(".")[1]!;
        if (seen[seen.length - 1] !== field) seen.push(field);
      }
      return seen;
    };
    expect(order(0)).toEqual([
      "icon",
      "tap_action",
      "hide_when_inactive",
      "visibility",
    ]);
    expect(order(1)).toEqual([
      "entity",
      "hide_when_inactive",
      "tap_action",
      "visibility",
    ]);
  });
});

describe("isItemVisible", () => {
  const unmet: Condition[] = [
    {
      type: "state",
      entityId: "light.x",
      state: ["on"],
    } as unknown as Condition,
  ];
  const lookup = () => undefined;

  it("hides only when hide_when_inactive is set and the item is confirmed inactive", () => {
    for (const hideWhenInactive of [true, false])
      for (const confirmedInactive of [true, false])
        expect(
          isItemVisible(
            { hideWhenInactive, visibility: [] },
            confirmedInactive,
            lookup,
          ),
        ).toBe(!(hideWhenInactive && confirmedInactive));
  });

  it("hides when a visibility condition is not met", () => {
    expect(
      isItemVisible(
        { hideWhenInactive: false, visibility: unmet },
        false,
        lookup,
      ),
    ).toBe(false);
  });
});
