import { describe, expect, it } from "vitest";
import { conditionsMet } from "../../src/status/conditions";
import { parseVisibility } from "../../src/status/visibility-config";
import { stateObject } from "../shared/hass-fixture";

type S = ReturnType<typeof stateObject>;
const lookupOf = (states: S[]) => {
  const map = new Map(states.map((s) => [s.entity_id, s]));
  return (id: string) => map.get(id);
};

/** Parse then evaluate, the way an item does. */
function run(
  raw: unknown,
  states: S[],
  defaultEntity: string | null = "light.a",
) {
  const parsed = parseVisibility(
    raw,
    defaultEntity ?? undefined,
    "items[0].visibility",
  );
  return {
    visible: conditionsMet(parsed.conditions, lookupOf(states)),
    problems: parsed.problems,
    count: parsed.conditions.length,
  };
}

const on = stateObject("light.a", "on");
const off = stateObject("light.a", "off");

describe("state conditions", () => {
  it("matches the item's own entity by default, exactly and case-sensitively", () => {
    const c = { condition: "state", state: "on" };
    expect(run(c, [on]).visible).toBe(true);
    expect(run(c, [off]).visible).toBe(false);
    expect(run({ condition: "state", state: "On" }, [on]).visible).toBe(false);
  });

  it("accepts a list of states and a single object as a one-item list", () => {
    const list = [{ condition: "state", state: ["on", "unknown"] }];
    expect(run(list, [on]).visible).toBe(true);
    expect(run(list, [off]).visible).toBe(false);
  });

  it("prefers entity_id over entity over the item's entity", () => {
    const states = [
      stateObject("light.a", "off"),
      stateObject("light.b", "on"),
      stateObject("light.c", "off"),
    ];
    const base = { condition: "state", state: "on" };
    expect(run({ ...base, entity: "light.b" }, states).visible).toBe(true);
    expect(
      run({ ...base, entity: "light.c", entity_id: "light.b" }, states).visible,
    ).toBe(true);
    expect(
      run({ ...base, entity: "light.b", entity_id: "light.c" }, states).visible,
    ).toBe(false);
  });

  it("compares a missing entity against unknown, and lets state_not match it", () => {
    expect(run({ condition: "state", state: "unknown" }, []).visible).toBe(
      true,
    );
    expect(run({ condition: "state", state: "on" }, []).visible).toBe(false);
    expect(run({ condition: "state", state_not: "off" }, []).visible).toBe(
      true,
    );
    expect(
      run({ condition: "state", state_not: "off" }, [
        stateObject("light.a", "unavailable"),
      ]).visible,
    ).toBe(true);
  });

  it("lets state win over state_not", () => {
    const c = { condition: "state", state: "on", state_not: "on" };
    expect(run(c, [on]).visible).toBe(true);
  });

  it("compares attributes as strings, with a missing or null one as unknown", () => {
    const c = (state: string) => ({
      condition: "state",
      attribute: "mode",
      state,
    });
    const withMode = (mode: unknown) => [
      stateObject("light.a", "on", { mode }),
    ];
    expect(run(c("5"), withMode(5)).visible).toBe(true);
    expect(run(c("unknown"), withMode(null)).visible).toBe(true);
    expect(run(c("unknown"), [on]).visible).toBe(true);
    expect(run(c("unknown"), []).visible).toBe(true);
  });

  it("compares every attribute value as String(value)", () => {
    const c = (state: string) => ({
      condition: "state",
      attribute: "mode",
      state,
    });
    const withMode = (mode: unknown) => [
      stateObject("light.a", "on", { mode }),
    ];
    expect(run(c("1,2"), withMode([1, 2])).visible).toBe(true);
    expect(run(c("[object Object]"), withMode({ a: 1 })).visible).toBe(true);
    expect(run(c('{"a":1}'), withMode({ a: 1 })).visible).toBe(false);
  });

  it("treats a blank attribute as absent and warns for a non-string one", () => {
    for (const attribute of ["", "  "]) {
      const result = run({ condition: "state", attribute, state: "on" }, [on]);
      expect(result.visible).toBe(true);
      expect(result.problems).toEqual([]);
    }
    const bad = run({ condition: "state", attribute: 5, state: "on" }, [on]);
    expect(bad.count).toBe(0);
    expect(bad.problems).toHaveLength(1);
  });

  it("treats a blank entity_id or entity as absent, but not an invalid one", () => {
    const states = [
      stateObject("light.a", "off"),
      stateObject("light.b", "on"),
    ];
    const base = { condition: "state", state: "on" };
    expect(
      run({ ...base, entity_id: "", entity: "light.b" }, states).visible,
    ).toBe(true);
    expect(run({ ...base, entity_id: " ", entity: "" }, states).visible).toBe(
      false,
    );
    expect(run({ ...base, entity: "  " }, states).problems).toEqual([]);
    const invalid = run(
      { ...base, entity_id: "nope", entity: "light.b" },
      states,
    );
    expect(invalid.count).toBe(0);
    expect(invalid.problems).toHaveLength(1);
  });

  it("compares state values literally, not as entity IDs", () => {
    const states = [stateObject("light.a", "on"), stateObject("light.b", "on")];
    expect(run({ condition: "state", state: "light.b" }, states).visible).toBe(
      false,
    );
  });

  it("keeps an empty list usable: state never matches, state_not always does", () => {
    expect(run({ condition: "state", state: [] }, [on]).visible).toBe(false);
    expect(run({ condition: "state", state_not: [] }, [on]).visible).toBe(true);
  });
});

describe("numeric_state conditions", () => {
  const reading = (value: string) => [stateObject("sensor.t", value)];
  const num = (extra: Record<string, unknown>) => ({
    condition: "numeric_state",
    entity: "sensor.t",
    ...extra,
  });

  it("applies strict above and below bounds", () => {
    expect(run(num({ above: 5 }), reading("6")).visible).toBe(true);
    expect(run(num({ above: 5 }), reading("5")).visible).toBe(false);
    expect(run(num({ below: 5 }), reading("5")).visible).toBe(false);
    expect(run(num({ above: 1, below: 5 }), reading("3")).visible).toBe(true);
    expect(run(num({ above: 1, below: 5 }), reading("7")).visible).toBe(false);
  });

  it("converts with Number(), so an empty state is 0 and text is not met", () => {
    expect(run(num({ below: 1 }), reading("")).visible).toBe(true);
    expect(run(num({ above: -1 }), reading("unknown")).visible).toBe(false);
    expect(run(num({ below: 100 }), reading("unavailable")).visible).toBe(
      false,
    );
    expect(run(num({ above: 5 }), reading("0x10")).visible).toBe(true);
  });

  it("does not meet a missing entity", () => {
    expect(run(num({ below: 100 }), []).visible).toBe(false);
  });

  it("reads attributes, with null as 0 and a missing one not met", () => {
    const attr = (extra: Record<string, unknown>) =>
      num({ attribute: "level", ...extra });
    const withLevel = (level: unknown) => [
      stateObject("sensor.t", "on", { level }),
    ];
    expect(run(attr({ above: 3 }), withLevel(4)).visible).toBe(true);
    expect(run(attr({ below: 1 }), withLevel(null)).visible).toBe(true);
    expect(
      run(attr({ below: 1 }), [stateObject("sensor.t", "on")]).visible,
    ).toBe(false);
  });

  it("uses another entity's state as a bound and ignores one that is not a number", () => {
    const states = [
      stateObject("sensor.t", "10"),
      stateObject("input_number.limit", "8"),
      stateObject("input_text.bad", "high"),
    ];
    expect(run(num({ above: "input_number.limit" }), states).visible).toBe(
      true,
    );
    expect(run(num({ below: "input_number.limit" }), states).visible).toBe(
      false,
    );
    // An entity bound whose state is not a number, or that has no state, is
    // ignored when evaluated, without a warning: its state can change.
    for (const above of ["input_text.bad", "sensor.missing"]) {
      const result = run(num({ above, below: 20 }), states);
      expect(result.visible).toBe(true);
      expect(result.problems).toEqual([]);
    }
    expect(run(num({ above: "7" }), states).visible).toBe(true);
  });

  it("reads an entity-ID-shaped bound with no state as the number it spells", () => {
    expect(run(num({ above: "1.5" }), reading("1")).visible).toBe(false);
    expect(run(num({ above: "1.5" }), reading("2")).visible).toBe(true);
    expect(run(num({ below: "10.5" }), reading("10")).visible).toBe(true);
    expect(run(num({ below: "0.5" }), reading("1")).visible).toBe(false);
  });

  it("prefers an existing entity over the number an entity-ID-shaped bound spells", () => {
    const states = [stateObject("sensor.t", "3"), stateObject("sensor.1", "9")];
    // "sensor.1" is an entity here; "1.5" would read as 1.5 if it were not.
    expect(run(num({ above: "sensor.1" }), states).visible).toBe(false);
    const numeric = [stateObject("sensor.t", "2"), stateObject("1.5", "9")];
    expect(run(num({ above: "1.5" }), numeric).visible).toBe(false);
  });

  it("ignores an entity-ID-shaped bound that does not exist and is not numeric", () => {
    const result = run(num({ above: "sensor.gone" }), reading("1"));
    expect(result.visible).toBe(true);
    expect(result.problems).toEqual([]);
  });

  it("warns for a literal bound that can never be a number and ignores it", () => {
    for (const above of ["20°C", "nonsense", "sensor.temp-1", Number.NaN]) {
      const result = run(num({ above, below: 0 }), reading("1"));
      expect(result.visible).toBe(false);
      expect(result.problems).toEqual([
        {
          level: "warning",
          path: "items[0].visibility",
          message: "above must be a number or an entity ID; it is ignored",
        },
      ]);
    }
  });

  it("warns for a bound that is not a number or string and ignores it", () => {
    const both = run(num({ above: true, below: 0 }), reading("1"));
    expect(both.visible).toBe(false);
    expect(both.problems).toEqual([
      {
        level: "warning",
        path: "items[0].visibility",
        message: "above must be a number or an entity ID; it is ignored",
      },
    ]);
  });

  it("skips a condition whose only bounds are unusable", () => {
    for (const bounds of [
      { above: true },
      { below: false },
      { above: {}, below: [1] },
      { above: "20°C" },
      { above: true, below: "abc" },
    ]) {
      const result = run(num(bounds), reading("1"));
      expect(result.visible).toBe(true);
      expect(result.problems).not.toHaveLength(0);
      for (const problem of result.problems)
        expect(problem).toMatchObject({
          level: "warning",
          path: "items[0].visibility",
          message: expect.stringMatching(/; the condition is skipped$/),
        });
    }
    // Kept without bounds it would be met by any number, and `not` would
    // then hide the item.
    const negated = run(
      { condition: "not", conditions: [num({ above: true })] },
      reading("1"),
    );
    expect(negated.visible).toBe(true);
    expect(negated.problems).toHaveLength(1);
    const typo = run(
      { condition: "not", conditions: [num({ above: "20°C" })] },
      reading("25"),
    );
    expect(typo.visible).toBe(true);
    expect(typo.problems).toHaveLength(1);
  });
});

describe("logical conditions", () => {
  const isOn = { condition: "state", state: "on" };
  const isOff = { condition: "state", state: "off" };

  it("combines with and, or, and not", () => {
    expect(
      run({ condition: "and", conditions: [isOn, isOff] }, [on]).visible,
    ).toBe(false);
    expect(
      run({ condition: "or", conditions: [isOn, isOff] }, [on]).visible,
    ).toBe(true);
    expect(run({ condition: "not", conditions: [isOn] }, [on]).visible).toBe(
      false,
    );
    expect(run({ condition: "not", conditions: [isOn] }, [off]).visible).toBe(
      true,
    );
    // not is met when not all are met.
    expect(
      run({ condition: "not", conditions: [isOn, isOff] }, [on]).visible,
    ).toBe(true);
  });

  it("accepts one condition object as conditions", () => {
    const result = run({ condition: "not", conditions: isOn }, [off]);
    expect(result.visible).toBe(true);
    expect(result.problems).toEqual([]);
  });

  it("nests to any depth", () => {
    const deep = {
      condition: "or",
      conditions: [
        isOff,
        {
          condition: "and",
          conditions: [{ condition: "not", conditions: [isOff] }, isOn],
        },
      ],
    };
    expect(run(deep, [on]).visible).toBe(true);
    expect(run(deep, [stateObject("light.a", "unknown")]).visible).toBe(false);
  });
});

describe("unusable conditions", () => {
  it("skips a condition that refers to itself, or nests too deeply, without throwing", () => {
    const cyclic: Record<string, unknown> = { condition: "and" };
    cyclic.conditions = [{ condition: "state", state: "on" }, cyclic];
    const result = run(cyclic, [off]);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]?.message).toMatch(
      /too deeply or refers to itself/,
    );
    // The valid sibling still applies.
    expect(result.visible).toBe(false);

    let deep: unknown = { condition: "state", state: "on" };
    for (let i = 0; i < 200; i++)
      deep = { condition: "not", conditions: [deep] };
    expect(() => run(deep, [on])).not.toThrow();
    expect(run(deep, [on]).problems.length).toBeGreaterThan(0);
  });

  it("skips an invalid nested condition inside not inside or, and evaluates the rest", () => {
    const cond = {
      condition: "or",
      conditions: [
        {
          condition: "not",
          conditions: [
            { condition: "state", entity: "bad id", state: "on" },
            { condition: "state", entity: "light.b", state: "on" },
          ],
        },
        { condition: "state", entity: "light.c", state: "on" },
      ],
    };
    const states = (b: string, c: string) => [
      stateObject("light.b", b),
      stateObject("light.c", c),
    ];
    const hidden = run(cond, states("on", "off"));
    expect(hidden.visible).toBe(false);
    expect(hidden.problems).toEqual([
      expect.objectContaining({
        path: "items[0].visibility.conditions[0].conditions[0]",
      }),
    ]);
    expect(run(cond, states("off", "off")).visible).toBe(true);
    expect(run(cond, states("on", "on")).visible).toBe(true);
  });

  it("skips an unsupported type with a warning, so it never hides the item", () => {
    for (const condition of ["screen", "user", "time", "template", "sun"]) {
      const result = run({ condition }, [off]);
      expect(result.visible).toBe(true);
      expect(result.problems).toHaveLength(1);
      expect(result.problems[0]).toMatchObject({
        level: "warning",
        path: "items[0].visibility",
      });
    }
  });

  it("skips the legacy shape with no condition key", () => {
    const result = run({ entity: "light.a", state: "on" }, [off]);
    expect(result.visible).toBe(true);
    expect(result.problems).toHaveLength(1);
  });

  it("skips a state condition without state or state_not", () => {
    const result = run({ condition: "state" }, [off]);
    expect(result.visible).toBe(true);
    expect(result.problems).toHaveLength(1);
  });

  it("skips a numeric_state condition without above or below", () => {
    expect(
      run({ condition: "numeric_state", entity: "sensor.t" }, []).problems,
    ).toHaveLength(1);
    // A bound that can never be a number leaves none, so it is skipped too.
    const result = run(
      { condition: "numeric_state", entity: "sensor.t", above: "nope" },
      [stateObject("sensor.t", "1")],
    );
    expect(result.problems).toEqual([
      {
        level: "warning",
        path: "items[0].visibility",
        message:
          "above must be a number or an entity ID; the condition is skipped",
      },
    ]);
    expect(result.visible).toBe(true);
  });

  it("skips a condition with no resolvable entity, or an invalid one", () => {
    const c = { condition: "state", state: "on" };
    const none = run(c, [], null);
    expect(none.visible).toBe(true);
    expect(none.problems).toHaveLength(1);
    expect(run({ ...c, entity: "not an id" }, [off]).problems).toHaveLength(1);
    expect(run({ ...c, entity: 5 }, [off]).visible).toBe(true);
  });

  it("skips state values that are not strings, and tells the user to quote", () => {
    for (const state of [0, true, [1], { a: 1 }, ["on", null]]) {
      const result = run({ condition: "state", state }, [off]);
      expect(result.visible).toBe(true);
      expect(result.problems).toHaveLength(1);
    }
    const bool = run({ condition: "state", state_not: false }, [off]);
    expect(bool.problems[0]?.message).toMatch(/quote/);
  });

  it("skips an empty conditions list, and one with no key without a warning", () => {
    expect(run({ condition: "and", conditions: [] }, [off])).toMatchObject({
      visible: true,
      count: 0,
    });
    expect(
      run({ condition: "and", conditions: [] }, [off]).problems,
    ).toHaveLength(1);
    const absent = run({ condition: "or" }, [off]);
    expect(absent.problems).toEqual([]);
    expect(absent.count).toBe(0);
  });

  it("skips a logical condition whose usable children were all skipped", () => {
    const result = run(
      { condition: "not", conditions: [{ condition: "screen" }] },
      [on],
    );
    // Home Assistant would treat the unusable child as unmet and show the
    // item through not; skipping the whole not has the same visible result,
    // and a skipped not never hides the item.
    expect(result.visible).toBe(true);
    expect(result.count).toBe(0);
    expect(result.problems).toHaveLength(1);
  });

  it("does not let a skipped child hide an item through not, or beat valid siblings in or", () => {
    const isOn = { condition: "state", state: "on" };
    const bad = { condition: "screen", media_query: "(min-width: 1px)" };
    expect(
      run({ condition: "not", conditions: [isOn, bad] }, [on]).visible,
    ).toBe(false);
    expect(
      run({ condition: "not", conditions: [isOn, bad] }, [off]).visible,
    ).toBe(true);
    expect(
      run({ condition: "or", conditions: [bad, isOn] }, [off]).visible,
    ).toBe(false);
    expect(
      run({ condition: "or", conditions: [bad, isOn] }, [on]).visible,
    ).toBe(true);
  });

  it("keeps valid siblings of a skipped condition in force", () => {
    const result = run(
      [{ condition: "screen" }, { condition: "state", state: "on" }],
      [off],
    );
    expect(result.visible).toBe(false);
    expect(result.problems).toHaveLength(1);
  });

  it("reports nested skips with their path", () => {
    const result = run(
      {
        condition: "and",
        conditions: [{ condition: "state", state: "on" }, { condition: "sun" }],
      },
      [on],
    );
    expect(result.problems[0]?.path).toBe("items[0].visibility.conditions[1]");
    const listed = run(
      [{ condition: "state", state: "on" }, { condition: "sun" }],
      [on],
    );
    expect(listed.problems[0]?.path).toBe("items[0].visibility[1]");
  });

  it("flags a non-object entry in a list", () => {
    for (const entry of ["on", 5, null, ["x"]]) {
      expect(run([entry], [off]).problems).toHaveLength(1);
    }
  });
});

describe("visibility values", () => {
  it("treats omitted, null, and an empty list as no conditions, without a warning", () => {
    for (const raw of [undefined, null, []]) {
      const result = run(raw, [off]);
      expect(result.visible).toBe(true);
      expect(result.problems).toEqual([]);
    }
  });

  it("warns and ignores a string, number, or boolean", () => {
    for (const raw of ["on", 3, true, false]) {
      const result = run(raw, [off]);
      expect(result.visible).toBe(true);
      expect(result.problems).toHaveLength(1);
    }
  });
});
