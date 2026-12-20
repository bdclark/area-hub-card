// @vitest-environment jsdom

import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { AreaHubCard } from "../../src/card/area-hub-card";

import { registerNativeFeatures } from "./features/ha-feature-stubs";

beforeAll(() => {
  registerNativeFeatures();
  if (!customElements.get("hui-card-features")) {
    customElements.define("hui-card-features", class extends HTMLElement {});
  }
  if (!customElements.get("hui-card-features-editor")) {
    customElements.define(
      "hui-card-features-editor",
      class extends HTMLElement {},
    );
  }
});

afterEach(() => {
  document.body.replaceChildren();
});

function makeCard(config: Record<string, unknown>): AreaHubCard {
  const card = new AreaHubCard();
  card.hass = {
    states: {},
    areas: { kitchen: { name: "Kitchen", icon: null } },
  };
  document.body.append(card);
  card.setConfig(config);
  return card;
}

describe("Area Hub Card feature prototype", () => {
  it("validates card-owned fields without changing the supplied object", () => {
    const original = {
      area: "kitchen",
      features: [{ type: "area-controls" }],
      grid_options: { rows: "auto" },
    };
    const snapshot = structuredClone(original);
    makeCard(original);
    expect(original).toEqual(snapshot);

    for (const [config, field] of [
      [{ area: " " }, "area"],
      [{ area: "kitchen", features: {} }, "features"],
      [{ area: "kitchen", features_position: "side" }, "features_position"],
      [{ area: "kitchen", exclude_entities: [5] }, "exclude_entities"],
      [{ area: "kitchen", tap_action: { action: "more-info" } }, "tap_action"],
      [{ area: "kitchen", icon_tap_action: [] }, "icon_tap_action"],
      [
        { area: "kitchen", icon_tap_action: { action: "toggle" } },
        "icon_tap_action",
      ],
      [
        { area: "kitchen", tap_action: { action: "navigate" } },
        "tap_action.navigation_path",
      ],
      [
        { area: "kitchen", icon_tap_action: { action: "url", url_path: " " } },
        "icon_tap_action.url_path",
      ],
      [
        {
          area: "kitchen",
          icon_tap_action: {
            action: "perform-action",
            perform_action: "light.toggle",
            data: [],
          },
        },
        "icon_tap_action.data",
      ],
      [
        {
          area: "kitchen",
          icon_tap_action: {
            action: "perform-action",
            perform_action: "light.toggle",
            target: { entity_id: 5 },
          },
        },
        "icon_tap_action.target.entity_id",
      ],
      [{ area: "kitchen", name: 7 }, "name"],
      [{ area: "kitchen", icon: [] }, "icon"],
      [{ area: "kitchen", sensor_classes: "temperature" }, "sensor_classes"],
      [{ area: "kitchen", sensor_classes: [5] }, "sensor_classes"],
      [{ area: "kitchen", alert_classes: "door" }, "alert_classes"],
      [{ area: "kitchen", alert_classes: [5] }, "alert_classes"],
      [{ area: "kitchen", icon_state_source: "bad" }, "icon_state_source"],
      [{ area: "kitchen", icon_state_source: "entity" }, "icon_state_entity"],
      [{ area: "kitchen", icon_state_entity: 2 }, "icon_state_entity"],
      [{ area: "kitchen", light_switch_label: [] }, "light_switch_label"],
      [{ area: "kitchen", icon_color: "state" }, "icon_color"],
      [{ area: "kitchen", icon_color: "banana" }, "icon_color"],
      [{ area: "kitchen", icon_color: "#xyz" }, "icon_color"],
      [{ area: "kitchen", icon_presentation: "filled" }, "icon_presentation"],
    ] as const) {
      const card = new AreaHubCard();
      expect(() => card.setConfig(config)).toThrow(field);
    }
  });

  it("forwards state, area context, position, and intact feature objects", async () => {
    const feature = { type: "area-controls", controls: ["light", "switch"] };
    const card = makeCard({
      area: "kitchen",
      features: [feature],
      features_position: "inline",
      exclude_entities: ["light.hidden"],
    });
    const firstHass = {
      areas: { kitchen: { name: "Kitchen" } },
      states: { "light.a": { state: "off" } },
    };
    card.hass = firstHass;
    await card.updateComplete;

    const host = card.shadowRoot?.querySelector(
      "hui-card-features",
    ) as HTMLElement & {
      hass: unknown;
      context: Record<string, unknown>;
      features: unknown[];
      position: string;
    };
    expect(host.hass).toBe(firstHass);
    expect(host.context).toEqual({
      area_id: "kitchen",
      exclude_entities: ["light.hidden"],
    });
    expect(host.context).not.toHaveProperty("entity_id");
    expect(host.features).toEqual([feature]);
    expect(host.features[0]).toBe(feature);
    expect(host.position).toBe("inline");

    const nextHass = {
      areas: { kitchen: { name: "Kitchen" } },
      states: { "light.a": { state: "on" } },
    };
    card.hass = nextHass;
    await card.updateComplete;
    expect(host.hass).toBe(nextHass);
  });

  it("keeps every configured slot in order across blank and invalid features", async () => {
    const card = makeCard({
      area: "kitchen",
      features_position: "inline",
      features: [
        { type: "area-controls" },
        { type: "custom:service-call" },
        { type: "unknown" },
        null,
      ],
    });
    await card.updateComplete;
    const slots = [...(card.shadowRoot?.querySelectorAll(".slot") ?? [])];
    expect(
      slots.map((slot) => slot.getAttribute("data-feature-index")),
    ).toEqual(["0", "1", "2", "3"]);
    expect(slots[0]?.classList.contains("full")).toBe(false);
    expect(slots[1]?.classList.contains("full")).toBe(false);
    expect(slots[2]?.classList.contains("full")).toBe(false);
    expect(slots[3]?.classList.contains("full")).toBe(true);
    expect(slots[3]?.textContent).toContain("features[3]");
  });

  it("recreates a hosted feature when its nested configuration changes", async () => {
    const first = { type: "area-controls", controls: ["light"] };
    const card = makeCard({ area: "kitchen", features: [first] });
    await card.updateComplete;
    const oldHost = card.shadowRoot?.querySelector("hui-card-features");

    const revised = { type: "area-controls", controls: ["light", "switch"] };
    card.setConfig({ area: "kitchen", features: [revised] });
    await card.updateComplete;
    const newHost = card.shadowRoot?.querySelector(
      "hui-card-features",
    ) as HTMLElement & {
      features: unknown[];
    };
    expect(newHost).not.toBe(oldHost);
    expect(newHost.features[0]).toBe(revised);
  });

  it("sizes Bottom and Inline from configured count, including blank items", () => {
    for (let count = 0; count <= 5; count += 1) {
      for (const position of ["bottom", "inline"] as const) {
        const card = makeCard({
          area: "kitchen",
          features_position: position,
          features: Array.from({ length: count }, () => ({
            type: "area-controls",
          })),
        });
        const expectedRows =
          position === "bottom"
            ? 1 + count
            : 1 + Math.ceil(Math.max(0, count - 1) / 2);
        const expectedColumns = position === "inline" && count > 0 ? 12 : 6;
        expect(card.getGridOptions()).toEqual({
          columns: expectedColumns,
          min_columns: expectedColumns,
          rows: expectedRows,
          min_rows: expectedRows,
        });
        expect(card.getCardSize()).toBe(expectedRows);
        card.remove();
      }
    }
  });

  it("fires a Navigate body action without treating feature clicks as body clicks", async () => {
    const config = {
      area: "kitchen",
      tap_action: { action: "navigate", navigation_path: "/lovelace/home" },
      features: [{ type: "area-controls" }],
    };
    const card = makeCard(config);
    await card.updateComplete;
    const actions: CustomEvent[] = [];
    card.addEventListener("hass-action", (event) =>
      actions.push(event as CustomEvent),
    );

    card.shadowRoot
      ?.querySelector("hui-card-features")
      ?.dispatchEvent(
        new MouseEvent("click", { bubbles: true, composed: true }),
      );
    expect(actions).toHaveLength(0);

    card.shadowRoot
      ?.querySelector(".icon-target")
      ?.dispatchEvent(
        new MouseEvent("click", { bubbles: true, composed: true }),
      );
    expect(actions).toHaveLength(0);

    card.shadowRoot
      ?.querySelector(".body-target")
      ?.dispatchEvent(
        new MouseEvent("click", { bubbles: true, composed: true }),
      );
    expect(actions).toHaveLength(1);
    expect(actions[0]?.detail).toEqual({ config, action: "tap" });
  });

  it("keeps body, icon, and feature actions independent across pointer and keyboard input", async () => {
    const config = {
      area: "kitchen",
      tap_action: { action: "navigate", navigation_path: "/lovelace/kitchen" },
      icon_tap_action: {
        action: "perform-action",
        perform_action: "light.toggle",
        data: { transition: 2 },
        target: { entity_id: "light.kitchen" },
      },
      features: [{ type: "area-controls" }],
    };
    const card = makeCard(config);
    await card.updateComplete;
    const events: CustomEvent[] = [];
    card.addEventListener("hass-action", (event) =>
      events.push(event as CustomEvent),
    );
    const body = card.shadowRoot?.querySelector(".body-target") as HTMLElement;
    const icon = card.shadowRoot?.querySelector(".icon-target") as HTMLElement;
    expect([...card.shadowRoot!.querySelectorAll('[role="button"]')]).toEqual([
      body,
      icon,
    ]);
    expect(body.getAttribute("aria-label")).toBe("Kitchen");
    expect(icon.getAttribute("aria-label")).toBe("Kitchen icon");
    expect(body.tabIndex).toBe(0);
    expect(icon.tabIndex).toBe(0);

    body.click();
    icon.click();
    for (const key of ["Enter", " "]) {
      body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      icon.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    }
    card.shadowRoot
      ?.querySelector("hui-card-features")
      ?.dispatchEvent(
        new MouseEvent("click", { bubbles: true, composed: true }),
      );
    expect(events).toHaveLength(6);
    expect(
      events.map((event) => event.detail.config.tap_action.action),
    ).toEqual([
      "navigate",
      "perform-action",
      "navigate",
      "perform-action",
      "navigate",
      "perform-action",
    ]);
    expect(events[0]?.detail.config).toBe(config);
    expect(events[1]?.detail.config.tap_action).toBe(config.icon_tap_action);
    expect(config.tap_action).toEqual({
      action: "navigate",
      navigation_path: "/lovelace/kitchen",
    });
  });

  it("omits inactive surfaces from the tab order while isolating icon taps", async () => {
    const card = makeCard({
      area: "kitchen",
      icon_tap_action: { action: "url", url_path: "https://example.com" },
    });
    await card.updateComplete;
    const body = card.shadowRoot?.querySelector(".body-target") as HTMLElement;
    const icon = card.shadowRoot?.querySelector(".icon-target") as HTMLElement;
    expect(body.hasAttribute("role")).toBe(false);
    expect(body.hasAttribute("tabindex")).toBe(false);
    expect(icon.getAttribute("role")).toBe("button");
    const events: CustomEvent[] = [];
    card.addEventListener("hass-action", (event) =>
      events.push(event as CustomEvent),
    );
    body.click();
    icon.click();
    expect(events).toHaveLength(1);
    expect(events[0]?.detail.config.tap_action.url_path).toBe(
      "https://example.com",
    );

    card.setConfig({
      area: "kitchen",
      tap_action: { action: "navigate", navigation_path: "/kitchen" },
      icon_tap_action: { action: "none" },
    });
    await card.updateComplete;
    const noneIcon = card.shadowRoot?.querySelector(
      ".icon-target",
    ) as HTMLElement;
    expect(noneIcon.hasAttribute("tabindex")).toBe(false);
    noneIcon.click();
    expect(events).toHaveLength(1);
  });

  it("updates the icon presentation from state without changing feature layout", async () => {
    const card = makeCard({
      area: "kitchen",
      icon_color: "#0088cc",
      icon_presentation: "tinted",
      features: [{ type: "area-controls" }],
    });
    const base = {
      areas: { kitchen: { name: "Kitchen" } },
      entities: { "light.kitchen": { area_id: "kitchen" } },
      devices: {},
    };
    card.hass = {
      ...base,
      states: { "light.kitchen": { state: "off" } },
    };
    await card.updateComplete;
    let target = card.shadowRoot?.querySelector(".icon-target") as HTMLElement;
    expect(target.classList.contains("active")).toBe(false);
    expect(target.style.getPropertyValue("--area-hub-active-icon-color")).toBe(
      "",
    );

    card.hass = {
      ...base,
      states: { "light.kitchen": { state: "on" } },
    };
    await card.updateComplete;
    target = card.shadowRoot?.querySelector(".icon-target") as HTMLElement;
    expect(target.classList.contains("active")).toBe(true);
    expect(target.classList.contains("tinted")).toBe(true);
    expect(target.style.getPropertyValue("--area-hub-active-icon-color")).toBe(
      "#0088cc",
    );
    expect(card.getGridOptions().rows).toBe(2);

    card.setConfig({ area: "kitchen", icon_state_source: "none" });
    await card.updateComplete;
    expect(
      card.shadowRoot
        ?.querySelector(".icon-target")
        ?.classList.contains("active"),
    ).toBe(false);
  });
});
