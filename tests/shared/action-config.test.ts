import { describe, expect, it } from "vitest";
import { checkAction } from "../../src/shared/action-config";

const feature = ["none", "more-info", "navigate", "url"];
const card = ["none", "navigate", "url", "perform-action"];

describe("checkAction", () => {
  it("accepts valid actions without problems", () => {
    for (const action of [
      { action: "none" },
      { action: "more-info" },
      { action: "more-info", entity: "light.kitchen" },
      // A null or blank entity counts as omitted.
      { action: "more-info", entity: null },
      { action: "more-info", entity: "" },
      { action: "more-info", entity: "  " },
      { action: "navigate", navigation_path: "/home" },
      { action: "url", url_path: "https://example.com" },
    ]) {
      expect(checkAction(action, feature, "tap_action")).toEqual([]);
    }
  });

  it("reports deferred, unknown and malformed actions as distinct kinds", () => {
    const kinds = ["toggle", "perform-action", "hold", "NONE"].map(
      (name) => checkAction({ action: name }, feature, "tap_action")[0],
    );
    expect(kinds.map((problem) => problem?.kind)).toEqual([
      "deferred",
      "deferred",
      "unknown",
      "unknown",
    ]);
    expect(new Set(kinds.slice(0, 2).map((p) => p?.message)).size).toBe(2);
    expect(kinds[0]?.message).not.toBe(kinds[2]?.message);
    for (const value of [undefined, null, "none", [], {}, { action: 1 }]) {
      const [problem] = checkAction(value, feature, "tap_action");
      expect(problem?.kind).toBe("malformed");
      expect(problem?.path).toBe("tap_action");
    }
  });

  it("requires nonblank paths and a valid more-info entity", () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ action: "navigate" }, "tap_action.navigation_path"],
      [
        { action: "navigate", navigation_path: "  " },
        "tap_action.navigation_path",
      ],
      [{ action: "url", url_path: 3 }, "tap_action.url_path"],
      [{ action: "more-info", entity: "kitchen" }, "tap_action.entity"],
      [{ action: "more-info", entity: 4 }, "tap_action.entity"],
    ];
    for (const [action, path] of cases) {
      const problems = checkAction(action, feature, "tap_action");
      expect(problems).toHaveLength(1);
      expect(problems[0]).toMatchObject({ kind: "malformed", path });
    }
  });

  it("ignores fields that do not apply and passes confirmation through", () => {
    expect(
      checkAction(
        {
          action: "none",
          entity: "bad",
          navigation_path: 5,
          data: 1,
          target: 2,
          confirmation: { text: "Sure?" },
        },
        feature,
        "tap_action",
      ),
    ).toEqual([]);
  });

  it("keeps the card's perform-action checks in their original order", () => {
    const action = {
      action: "perform-action",
      navigation_path: 1,
      data: [],
      target: { entity_id: [1], area_id: 2 },
    };
    expect(checkAction(action, card, "tap_action").map((p) => p.path)).toEqual([
      "tap_action.navigation_path",
      "tap_action.perform_action",
      "tap_action.data",
      "tap_action.target.entity_id",
      "tap_action.target.area_id",
    ]);
    expect(
      checkAction(
        {
          action: "perform-action",
          perform_action: "light.toggle",
          target: { entity_id: ["light.a"], device_id: "d" },
        },
        card,
        "tap_action",
      ),
    ).toEqual([]);
  });

  it("does not accept more-info where it is not allowed", () => {
    const [problem] = checkAction({ action: "more-info" }, card, "tap_action");
    expect(problem?.kind).toBe("unknown");
  });

  it("reports input that throws on access as malformed instead of throwing", () => {
    const boom = (): never => {
      throw new Error("boom");
    };
    const getter = {
      get action(): string {
        return boom();
      },
    };
    const proxy = new Proxy({}, { get: boom, has: boom, ownKeys: boom });
    for (const hostile of [getter, proxy]) {
      let problems: ReturnType<typeof checkAction> = [];
      expect(() => {
        problems = checkAction(hostile, feature, "tap_action");
      }).not.toThrow();
      expect(problems).toEqual([
        {
          path: "tap_action",
          kind: "malformed",
          message: "tap_action has an invalid action",
        },
      ]);
    }
  });

  it("words deferred, unknown and malformed messages consistently", () => {
    expect(
      checkAction({ action: "toggle" }, feature, "tap_action")[0]?.message,
    ).toBe('tap_action has a deferred action "toggle"');
    expect(
      checkAction({ action: "x" }, feature, "tap_action")[0]?.message,
    ).toBe('tap_action has an unknown action "x"');
    expect(checkAction(null, feature, "tap_action")[0]?.message).toBe(
      "tap_action has an invalid action",
    );
  });
});
