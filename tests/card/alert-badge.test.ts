// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { narrowHass } from "../../src/shared/hass";
import {
  alertClassSuggestions,
  alertDescription,
  selectAlert,
} from "../../src/card/alert-badge";
import { AreaHubCard } from "../../src/card/area-hub-card";

const config = { area: "kitchen", alert_classes: ["door", "motion"] };

function makeHass() {
  return {
    areas: { kitchen: { name: "Kitchen" } },
    devices: { kitchen_device: { area_id: "kitchen" } },
    entities: {
      "binary_sensor.kitchen_z_door": { area_id: "kitchen" },
      "binary_sensor.kitchen_motion": { device_id: "kitchen_device" },
      "binary_sensor.kitchen_a_door": { area_id: "kitchen" },
      "binary_sensor.other": { area_id: "living_room" },
    } as Record<string, Record<string, unknown>>,
    states: {
      "binary_sensor.kitchen_z_door": {
        entity_id: "binary_sensor.kitchen_z_door",
        state: "on",
        attributes: {
          device_class: "door",
          friendly_name: "Back Door",
          icon: "mdi:door",
        },
      },
      "binary_sensor.kitchen_motion": {
        entity_id: "binary_sensor.kitchen_motion",
        state: "on",
        attributes: { device_class: "motion", friendly_name: "Kitchen Motion" },
      },
      "binary_sensor.kitchen_a_door": {
        entity_id: "binary_sensor.kitchen_a_door",
        state: "on",
        attributes: {
          device_class: "door",
          friendly_name: "Front Door",
          icon: "mdi:door-open",
        },
      },
      "binary_sensor.other": {
        entity_id: "binary_sensor.other",
        state: "on",
        attributes: { device_class: "door" },
      },
    } as Record<
      string,
      { entity_id: string; state: string; attributes: Record<string, unknown> }
    >,
    formatEntityName: vi.fn(
      (state: { attributes: Record<string, unknown> }) =>
        state.attributes.friendly_name,
    ),
    formatEntityState: vi.fn(() => "Open"),
  };
}

afterEach(() => document.body.replaceChildren());

describe("alert badge selection", () => {
  it("uses class order and the lowest active entity ID regardless of registry order", () => {
    const hass = makeHass();
    expect(selectAlert(config, narrowHass(hass))?.entityId).toBe(
      "binary_sensor.kitchen_a_door",
    );
    hass.states["binary_sensor.kitchen_a_door"]!.state = "off";
    expect(selectAlert(config, narrowHass(hass))?.entityId).toBe(
      "binary_sensor.kitchen_z_door",
    );
    hass.states["binary_sensor.kitchen_z_door"]!.state = "unavailable";
    expect(selectAlert(config, narrowHass(hass))?.entityId).toBe(
      "binary_sensor.kitchen_motion",
    );
    hass.states["binary_sensor.kitchen_motion"]!.state = "unknown";
    expect(selectAlert(config, narrowHass(hass))).toBeUndefined();
    expect(
      selectAlert({ ...config, alert_classes: [] }, narrowHass(makeHass())),
    ).toBeUndefined();
    expect(
      selectAlert(
        { ...config, alert_classes: ["motion", "door"] },
        narrowHass(makeHass()),
      )?.entityId,
    ).toBe("binary_sensor.kitchen_motion");
  });

  it("shares area, registry, hidden, category, and exclusion rules with suggestions", () => {
    const hass = makeHass();
    hass.entities["binary_sensor.kitchen_a_door"]!.hidden_by = "user";
    hass.entities["binary_sensor.kitchen_z_door"]!.entity_category =
      "diagnostic";
    expect(selectAlert(config, narrowHass(hass))?.entityId).toBe(
      "binary_sensor.kitchen_motion",
    );
    expect(
      alertClassSuggestions(narrowHass(hass), "kitchen", [], ["custom"]),
    ).toEqual(["custom", "motion"]);
    hass.entities["binary_sensor.kitchen_motion"]!.area_id = "living_room";
    expect(selectAlert(config, narrowHass(hass))).toBeUndefined();
    hass.entities["binary_sensor.kitchen_motion"]!.area_id = undefined;
    delete hass.states["binary_sensor.kitchen_motion"];
    expect(selectAlert(config, narrowHass(hass))).toBeUndefined();
    hass.states["binary_sensor.kitchen_motion"] = {
      entity_id: "binary_sensor.kitchen_motion",
      state: "on",
      attributes: { device_class: "motion" },
    };
    expect(
      selectAlert(
        { ...config, exclude_entities: ["binary_sensor.kitchen_motion"] },
        narrowHass(hass),
      ),
    ).toBeUndefined();
    delete hass.entities["binary_sensor.kitchen_motion"];
    expect(selectAlert(config, narrowHass(hass))).toBeUndefined();
  });

  it("uses Home Assistant's display name and localized state with the area name", () => {
    const hass = makeHass();
    const alert = selectAlert(config, narrowHass(hass))!;
    expect(
      alertDescription({ ...config, name: "Lounge" }, narrowHass(hass), alert),
    ).toBe("Kitchen, Front Door, Open");
    expect(hass.formatEntityName).toHaveBeenCalledWith(alert.state);
    expect(hass.formatEntityState).toHaveBeenCalledWith(alert.state);
  });

  it("falls back to the friendly name and a generic state when formatters fail", () => {
    const hass = makeHass();
    const alert = selectAlert(config, narrowHass(hass))!;
    hass.formatEntityName.mockImplementation(() => {
      throw new Error("frontend error");
    });
    hass.formatEntityState.mockReturnValue(" ");
    expect(alertDescription(config, narrowHass(hass), alert)).toBe(
      "Kitchen, Front Door, Active",
    );
  });

  it("falls back to the registry name, then the entity ID, without a usable friendly name", () => {
    const hass = makeHass();
    const alert = selectAlert(config, narrowHass(hass))!;
    hass.formatEntityName.mockReturnValue(undefined);
    expect(
      alertDescription(config, narrowHass(hass), {
        ...alert,
        attributes: {},
        entry: { name: "Front door contact" },
      }),
    ).toBe("Kitchen, Front door contact, Open");
    expect(
      alertDescription(config, narrowHass(hass), {
        ...alert,
        attributes: { friendly_name: " " },
        entry: {},
      }),
    ).toBe("Kitchen, binary_sensor.kitchen_a_door, Open");
  });

  it("uses the area ID when the area has no usable name", () => {
    const hass = makeHass();
    const alert = selectAlert(config, narrowHass(hass))!;
    hass.areas.kitchen.name = "";
    expect(alertDescription(config, narrowHass(hass), alert)).toBe(
      "kitchen, Front Door, Open",
    );
  });
});

describe("alert badge rendering", () => {
  it("forwards current HA context for default and registry-overridden alert icons", async () => {
    const hass = makeHass();
    delete hass.states["binary_sensor.kitchen_a_door"]!.attributes.icon;
    const card = new AreaHubCard();
    card.hass = hass;
    card.setConfig(config);
    document.body.append(card);
    await card.updateComplete;
    const stateIcon = card.shadowRoot!.querySelector(
      "ha-state-icon",
    ) as HTMLElement & {
      hass: unknown;
      stateObj: unknown;
    };
    expect(stateIcon.hass).toBe(hass);
    expect(stateIcon.stateObj).toBe(
      hass.states["binary_sensor.kitchen_a_door"],
    );

    const withRegistryIcon = {
      ...hass,
      entities: {
        ...hass.entities,
        "binary_sensor.kitchen_a_door": {
          area_id: "kitchen",
          icon: "mdi:star",
        },
      },
    };
    card.hass = withRegistryIcon;
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector("ha-state-icon")).toBe(stateIcon);
    expect(stateIcon.hass).toBe(withRegistryIcon);
    expect(stateIcon.stateObj).toBe(
      hass.states["binary_sensor.kitchen_a_door"],
    );

    const next: typeof hass = {
      ...withRegistryIcon,
      states: {
        ...hass.states,
        "binary_sensor.kitchen_a_door": {
          ...hass.states["binary_sensor.kitchen_a_door"]!,
          state: "off",
        },
      },
    };
    card.hass = next;
    await card.updateComplete;
    expect(stateIcon.hass).toBe(next);
    expect(stateIcon.stateObj).toBe(
      next.states["binary_sensor.kitchen_z_door"],
    );
  });

  it("describes an actionable icon and follows only its action", async () => {
    const hass = makeHass();
    const card = new AreaHubCard();
    card.hass = hass;
    document.body.append(card);
    card.setConfig({
      ...config,
      name: "Kitchen Lab",
      tap_action: { action: "navigate", navigation_path: "/body" },
      icon_tap_action: { action: "navigate", navigation_path: "/icon" },
    });
    await card.updateComplete;
    const icon = card.shadowRoot?.querySelector(".icon-target") as HTMLElement;
    const badge = card.shadowRoot?.querySelector(".alert-badge") as HTMLElement;
    const description = card.shadowRoot?.querySelector(
      "#alert-description",
    ) as HTMLElement;
    expect(icon.getAttribute("aria-label")).toBe("Kitchen Lab icon");
    expect(icon.getAttribute("aria-describedby")).toBe("alert-description");
    expect(description.hidden).toBe(true);
    expect(description.textContent).toBe("Kitchen, Front Door, Open");
    expect(badge.getAttribute("aria-hidden")).toBe("true");
    expect(
      (
        badge.querySelector("ha-state-icon") as HTMLElement & {
          stateObj: unknown;
        }
      ).stateObj,
    ).toBe(hass.states["binary_sensor.kitchen_a_door"]);
    const actions: CustomEvent[] = [];
    card.addEventListener("hass-action", (event) =>
      actions.push(event as CustomEvent),
    );
    badge.click();
    expect(actions).toHaveLength(1);
    expect(actions[0]?.detail.config.tap_action.navigation_path).toBe("/icon");

    hass.states["binary_sensor.kitchen_a_door"]!.state = "off";
    card.hass = { ...hass };
    await card.updateComplete;
    expect(
      card.shadowRoot?.querySelector("#alert-description")?.textContent,
    ).toBe("Kitchen, Back Door, Open");
    card.remove();
  });

  it("keeps a non-action alert readable without an extra tab stop and removes stale badges", async () => {
    const hass = makeHass();
    const card = new AreaHubCard();
    card.hass = hass;
    document.body.append(card);
    card.setConfig(config);
    await card.updateComplete;
    const icon = card.shadowRoot?.querySelector(".icon-target") as HTMLElement;
    expect(icon.hasAttribute("role")).toBe(false);
    expect(icon.hasAttribute("tabindex")).toBe(false);
    expect(icon.hasAttribute("aria-describedby")).toBe(false);
    expect(
      (card.shadowRoot?.querySelector("#alert-description") as HTMLElement)
        .hidden,
    ).toBe(false);
    for (const state of Object.values(hass.states)) state.state = "off";
    card.hass = { ...hass };
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".alert-badge")).toBeNull();
    expect(card.shadowRoot?.querySelector("#alert-description")).toBeNull();
    card.remove();
  });
});
