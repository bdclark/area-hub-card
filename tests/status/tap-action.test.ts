import { describe, expect, it } from "vitest";
import { narrowHass } from "../../src/shared/hass";
import {
  parseTapAction,
  resolveTap,
  sameDispatch,
} from "../../src/status/tap-action";
import { makeHass, stateObject } from "../shared/hass-fixture";

const path = "items[0].tap_action";
const hass = narrowHass(
  makeHass([stateObject("light.a", "on"), stateObject("sensor.b", "unknown")]),
)!;

describe("parseTapAction", () => {
  it("treats an omitted or null action as the default, with no warning", () => {
    for (const raw of [undefined, null]) {
      expect(parseTapAction(raw, path)).toEqual({
        tap: { kind: "default" },
        problems: [],
      });
    }
  });

  it("accepts the four supported actions and keeps them as written", () => {
    const actions = [
      { action: "none" },
      { action: "more-info", entity: "sensor.b" },
      { action: "navigate", navigation_path: "/lovelace/0" },
      { action: "url", url_path: "https://example.com", confirmation: true },
    ];
    for (const action of actions) {
      const parsed = parseTapAction(action, path);
      expect(parsed.problems).toEqual([]);
      expect(parsed.tap.kind === "explicit" && parsed.tap.action).toBe(action);
    }
  });

  it("warns about deferred actions and renders the item passive", () => {
    for (const action of ["toggle", "perform-action"]) {
      const { tap, problems } = parseTapAction({ action }, path);
      expect(tap.kind).toBe("passive");
      expect(problems).toEqual([
        {
          level: "warning",
          path,
          message: `has a deferred action "${action}"; the item is passive`,
        },
      ]);
    }
  });

  it("warns about an unknown action name", () => {
    const { tap, problems } = parseTapAction({ action: "call-service" }, path);
    expect(tap.kind).toBe("passive");
    expect(problems[0]?.message).toBe(
      'has an unknown action "call-service"; the item is passive',
    );
  });

  it("reports malformed actions with the field at fault", () => {
    const cases: [unknown, string][] = [
      ["navigate", path],
      [{}, path],
      [[], path],
      [{ action: 3 }, path],
      [{ action: "navigate" }, `${path}.navigation_path`],
      [
        { action: "navigate", navigation_path: "  " },
        `${path}.navigation_path`,
      ],
      [{ action: "url", url_path: 4 }, `${path}.url_path`],
      [{ action: "more-info", entity: "nope" }, `${path}.entity`],
    ];
    for (const [raw, at] of cases) {
      const { tap, problems } = parseTapAction(raw, path);
      expect(tap.kind).toBe("passive");
      expect(problems).toHaveLength(1);
      expect(problems[0]?.path).toBe(at);
      expect(problems[0]?.level).toBe("warning");
    }
  });

  it("treats a null or blank More-info entity as omitted, without a warning", () => {
    for (const entity of [null, "", "  "]) {
      const raw = { action: "more-info", entity, confirmation: true };
      expect(parseTapAction(raw, path)).toEqual({
        tap: {
          kind: "explicit",
          action: { action: "more-info", confirmation: true },
        },
        problems: [],
      });
      // The saved value is untouched.
      expect(raw.entity).toBe(entity);
    }
  });

  it("ignores fields that do not apply to the chosen action", () => {
    const parsed = parseTapAction(
      { action: "none", entity: "nope", navigation_path: 3 },
      path,
    );
    expect(parsed.problems).toEqual([]);
  });

  it("does not check perform-action fields, which only the card uses", () => {
    const parsed = parseTapAction(
      { action: "navigate", navigation_path: "/x", data: "bad" },
      path,
    );
    expect(parsed.problems).toEqual([]);
  });

  it("does not throw for a throwing getter", () => {
    const raw = {
      get action(): string {
        throw new Error("boom");
      },
    };
    expect(parseTapAction(raw, path).tap.kind).toBe("passive");
  });
});

describe("resolveTap", () => {
  const explicit = (action: Record<string, unknown>) =>
    parseTapAction(action, path).tap;

  it("opens More-info for the entity by default, once it has a state", () => {
    const result = resolveTap({ kind: "default" }, "light.a", hass, path);
    expect(result.dispatch).toEqual({
      entity: "light.a",
      tapAction: { action: "more-info" },
    });
    expect(result.problems).toEqual([]);
  });

  it("keeps unknown and unavailable entities interactive", () => {
    expect(
      resolveTap({ kind: "default" }, "sensor.b", hass, path).dispatch,
    ).toBeDefined();
  });

  it("is passive by default without a state, without repeating a warning", () => {
    const result = resolveTap({ kind: "default" }, "light.gone", hass, path);
    expect(result).toEqual({ dispatch: undefined, problems: [] });
    expect(
      resolveTap({ kind: "default" }, undefined, hass, path).dispatch,
    ).toBeUndefined();
  });

  it("is passive for none and for an already-reported invalid action", () => {
    expect(
      resolveTap(explicit({ action: "none" }), "light.a", hass, path),
    ).toEqual({ dispatch: undefined, problems: [] });
    expect(resolveTap({ kind: "passive" }, "light.a", hass, path)).toEqual({
      dispatch: undefined,
      problems: [],
    });
  });

  it("targets tap_action.entity instead of the item's entity", () => {
    const action = { action: "more-info", entity: "sensor.b" };
    const result = resolveTap(explicit(action), "light.gone", hass, path);
    expect(result.dispatch?.tapAction).toBe(action);
    expect(result.dispatch?.entity).toBe("light.gone");
    expect(result.problems).toEqual([]);
  });

  it("targets the item's entity when tap_action.entity is null or blank", () => {
    for (const entity of [null, "", "  "]) {
      const tap = explicit({ action: "more-info", entity });
      const result = resolveTap(tap, "light.a", hass, path);
      expect(result.dispatch).toEqual({
        entity: "light.a",
        tapAction: { action: "more-info" },
      });
      expect(result.problems).toEqual([]);
      // The copy is made once, so an update compares equal by reference.
      const again = resolveTap(tap, "light.a", hass, path);
      expect(sameDispatch(result.dispatch, again.dispatch)).toBe(true);
    }
    // With no item entity a blank override still has no target.
    const none = resolveTap(
      explicit({ action: "more-info", entity: "" }),
      undefined,
      hass,
      path,
    );
    expect(none.problems).toEqual([
      {
        level: "warning",
        path,
        message: "More-info has no target entity; the item is passive",
      },
    ]);
  });

  it("reports a missing override target at the entity field", () => {
    const result = resolveTap(
      explicit({ action: "more-info", entity: "sensor.gone" }),
      "light.a",
      hass,
      path,
    );
    expect(result.dispatch).toBeUndefined();
    expect(result.problems).toEqual([
      {
        level: "warning",
        path: `${path}.entity`,
        message: "Target not found; the item is passive",
      },
    ]);
  });

  it("is passive without repeating a warning when an explicit More-info targets its own missing entity", () => {
    const result = resolveTap(
      explicit({ action: "more-info" }),
      "light.gone",
      hass,
      path,
    );
    expect(result).toEqual({ dispatch: undefined, problems: [] });
  });

  it("reports an explicit More-info with no target at all", () => {
    const result = resolveTap(
      explicit({ action: "more-info" }),
      undefined,
      hass,
      path,
    );
    expect(result.dispatch).toBeUndefined();
    expect(result.problems[0]?.message).toContain("no target");
  });

  it("keeps navigate and url interactive whatever the entity's state", () => {
    for (const action of [
      { action: "navigate", navigation_path: "/x" },
      { action: "url", url_path: "https://example.com", confirmation: {} },
    ]) {
      const result = resolveTap(explicit(action), "light.gone", hass, path);
      expect(result.dispatch?.tapAction).toBe(action);
      expect(result.problems).toEqual([]);
    }
  });

  it("becomes interactive when the target appears", () => {
    const tap = explicit({ action: "more-info", entity: "sensor.new" });
    expect(resolveTap(tap, "light.a", hass, path).dispatch).toBeUndefined();
    const later = narrowHass(
      makeHass([stateObject("light.a", "on"), stateObject("sensor.new", "1")]),
    )!;
    expect(resolveTap(tap, "light.a", later, path).dispatch).toBeDefined();
  });
});

describe("sameDispatch", () => {
  it("compares by entity and action identity", () => {
    const tapAction = { action: "more-info" };
    expect(sameDispatch(undefined, undefined)).toBe(true);
    expect(sameDispatch({ entity: "a.b", tapAction }, undefined)).toBe(false);
    expect(
      sameDispatch({ entity: "a.b", tapAction }, { entity: "a.b", tapAction }),
    ).toBe(true);
    expect(
      sameDispatch(
        { entity: "a.b", tapAction },
        { entity: "a.b", tapAction: { ...tapAction } },
      ),
    ).toBe(false);
  });
});
