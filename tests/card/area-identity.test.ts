// @vitest-environment jsdom

import { beforeAll, describe, expect, it } from "vitest";
import { narrowHass } from "../../src/shared/hass";
import { resolveAreaIdentity } from "../../src/card/area-identity";
import { AreaHubCard } from "../../src/card/area-hub-card";

import { registerNativeFeatures } from "./features/ha-feature-stubs";

beforeAll(() => {
  registerNativeFeatures();
  if (!customElements.get("hui-card-features")) {
    customElements.define("hui-card-features", class extends HTMLElement {});
  }
});

describe("area identity", () => {
  it("waits for area data and reports a missing area only after it arrives", () => {
    const config = { area: "kitchen", name: "Lounge" };
    expect(resolveAreaIdentity(config, undefined)).toEqual({
      status: "pending",
    });
    expect(resolveAreaIdentity(config, narrowHass({ states: {} }))).toEqual({
      status: "pending",
    });
    expect(
      resolveAreaIdentity(config, narrowHass({ states: {}, areas: {} })),
    ).toEqual({
      status: "missing",
    });
    expect(
      resolveAreaIdentity(
        config,
        narrowHass({ states: {}, areas: { bedroom: { name: "Bedroom" } } }),
      ),
    ).toEqual({
      status: "missing",
    });
    expect(
      resolveAreaIdentity(
        config,
        narrowHass({ states: {}, areas: { kitchen: { name: "  " } } }),
      ),
    ).toEqual({
      status: "missing",
    });
  });

  it("uses overrides and preserves nonblank strings exactly", () => {
    const hass = {
      states: {},
      areas: { kitchen: { name: "Kitchen", icon: "mdi:fridge" } },
    };
    expect(resolveAreaIdentity({ area: "kitchen" }, narrowHass(hass))).toEqual({
      status: "ready",
      name: "Kitchen",
      icon: "mdi:fridge",
    });
    expect(
      resolveAreaIdentity(
        { area: "kitchen", name: " Kitchen Lab ", icon: " mdi:sofa " },
        narrowHass(hass),
      ),
    ).toEqual({
      status: "ready",
      name: " Kitchen Lab ",
      icon: " mdi:sofa ",
    });
    expect(
      resolveAreaIdentity(
        { area: "kitchen", name: " ", icon: "" },
        narrowHass(hass),
      ),
    ).toEqual({
      status: "ready",
      name: "Kitchen",
      icon: "mdi:fridge",
    });
    expect(
      resolveAreaIdentity(
        { area: "kitchen" },
        narrowHass({ states: {}, areas: { kitchen: { name: "Kitchen" } } }),
      ),
    ).toEqual({
      status: "ready",
      name: "Kitchen",
      icon: "mdi:texture-box",
    });
  });

  it("hides stale row and features on area changes, then recovers", async () => {
    const card = new AreaHubCard();
    document.body.append(card);
    card.setConfig({
      area: "kitchen",
      features: [{ type: "area-controls" }],
      tap_action: { action: "navigate", navigation_path: "/test" },
    });
    await card.updateComplete;
    expect(card.shadowRoot?.textContent).toContain("Loading area");
    expect(card.shadowRoot?.querySelector("hui-card-features")).toBeNull();

    card.hass = {
      states: {},
      areas: { kitchen: { name: "Kitchen", icon: "mdi:fridge" } },
    };
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".primary")?.textContent).toBe(
      "Kitchen",
    );
    expect(
      (
        card.shadowRoot?.querySelector("ha-icon") as HTMLElement & {
          icon: string;
        }
      ).icon,
    ).toBe("mdi:fridge");
    expect(card.shadowRoot?.querySelector("hui-card-features")).not.toBeNull();

    card.hass = {
      states: {},
      areas: { kitchen: { name: "Kitchen", icon: "mdi:stove" } },
    };
    await card.updateComplete;
    expect(
      (
        card.shadowRoot?.querySelector("ha-icon") as HTMLElement & {
          icon: string;
        }
      ).icon,
    ).toBe("mdi:stove");

    card.hass = { states: {}, areas: { bedroom: { name: "Bedroom" } } };
    await card.updateComplete;
    expect(card.shadowRoot?.textContent).toContain('Area "kitchen" not found');
    expect(card.shadowRoot?.querySelector(".main")).toBeNull();
    expect(card.shadowRoot?.querySelector("hui-card-features")).toBeNull();

    card.hass = { states: {}, areas: { kitchen: { name: "Kitchen Renamed" } } };
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".primary")?.textContent).toBe(
      "Kitchen Renamed",
    );
    expect(
      card.shadowRoot?.querySelector(".primary")?.getAttribute("title"),
    ).toBe("Kitchen Renamed");
    expect(card.shadowRoot?.querySelector("hui-card-features")).not.toBeNull();
    card.remove();
  });
});
