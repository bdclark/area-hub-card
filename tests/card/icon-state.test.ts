import { describe, expect, it, vi } from "vitest";
import { narrowHass } from "../../src/shared/hass";
import { iconActive, iconReferenceWarnings } from "../../src/card/icon-state";
import { watchLabels } from "../../src/card/label-registry";

const kitchen = {
  area: "kitchen",
  light_switch_label: "lighting_switch",
  exclude_entities: ["light.excluded"],
};

const hass = {
  devices: { kitchen_device: { area_id: "kitchen" } },
  entities: {
    "light.kitchen": { area_id: "kitchen", labels: [] },
    "light.excluded": { area_id: "kitchen", labels: [] },
    "switch.labeled": {
      device_id: "kitchen_device",
      labels: ["lighting_switch"],
    },
    "switch.device_label_only": { area_id: "kitchen", labels: [] },
    "switch.other": { area_id: "living_room", labels: ["lighting_switch"] },
    "light.hidden": { area_id: "kitchen", hidden_by: "user", labels: [] },
  },
  states: {
    "light.kitchen": { state: "off" },
    "light.excluded": { state: "on" },
    "switch.labeled": { state: "on" },
    "switch.device_label_only": { state: "on" },
    "switch.other": { state: "on" },
    "light.hidden": { state: "on" },
    "sensor.remote": { state: "on" },
  },
};

describe("icon state", () => {
  it("counts eligible area lights and directly labeled switches", () => {
    expect(
      iconActive(kitchen, narrowHass(hass), new Set(["lighting_switch"])),
    ).toBe(true);
    expect(
      iconActive(
        { area: "kitchen", exclude_entities: ["light.excluded"] },
        narrowHass(hass),
      ),
    ).toBe(false);
    expect(
      iconActive(
        kitchen,
        narrowHass({
          ...hass,
          states: {
            ...hass.states,
            "switch.labeled": { state: "off" },
            "light.kitchen": { state: "on" },
          },
        }),
      ),
    ).toBe(true);
    expect(iconActive(kitchen, narrowHass(hass), new Set())).toBe(false);
  });

  it("uses a selected state entity regardless of its area, domain, or exclusion", () => {
    const config = {
      ...kitchen,
      icon_state_source: "entity" as const,
      icon_state_entity: "sensor.remote",
      exclude_entities: ["sensor.remote"],
    };
    expect(iconActive(config, narrowHass(hass))).toBe(true);
    for (const state of ["off", "unknown", "unavailable", "1"]) {
      expect(
        iconActive(
          config,
          narrowHass({
            ...hass,
            states: { ...hass.states, "sensor.remote": { state } },
          }),
        ),
      ).toBe(false);
    }
    expect(iconActive(config, narrowHass({ ...hass, states: {} }))).toBe(false);
    expect(
      iconActive({ ...config, icon_state_source: "none" }, narrowHass(hass)),
    ).toBe(false);
  });

  it("warns only for the active source after registry data arrives", () => {
    const entityConfig = {
      ...kitchen,
      icon_state_source: "entity" as const,
      icon_state_entity: "sensor.missing",
    };
    expect(iconReferenceWarnings(entityConfig, narrowHass({}))).toEqual([]);
    expect(iconReferenceWarnings(entityConfig, narrowHass(hass))[0]).toContain(
      "icon_state_entity",
    );
    expect(
      iconReferenceWarnings(
        { ...entityConfig, icon_state_source: "none" },
        narrowHass(hass),
      ),
    ).toEqual([]);
    expect(
      iconReferenceWarnings(
        { ...kitchen, light_switch_label: "removed" },
        narrowHass(hass),
        new Set(["lighting_switch"]),
      )[0],
    ).toContain("light_switch_label");
    expect(
      iconReferenceWarnings(
        kitchen,
        narrowHass(hass),
        new Set(["lighting_switch"]),
      ),
    ).toEqual([]);
  });
});

describe("label registry updates", () => {
  it("loads IDs, refreshes on registry events, and stops after disconnect", async () => {
    let onRegistryChange: (() => void) | undefined;
    const stop = vi.fn();
    const sendMessagePromise = vi
      .fn()
      .mockResolvedValueOnce([
        { label_id: "lighting_switch", name: "Lighting switch" },
      ])
      .mockResolvedValueOnce([]);
    const updates: (ReadonlyMap<string, string> | undefined)[] = [];
    const dispose = watchLabels(
      {
        connection: {
          sendMessagePromise,
          subscribeEvents: (callback: () => void, name: string) => {
            expect(name).toBe("label_registry_updated");
            onRegistryChange = callback;
            return Promise.resolve(stop);
          },
        },
      },
      (labels) => updates.push(labels),
    );
    await vi.waitFor(() => expect(updates).toHaveLength(1));
    expect(updates[0]?.get("lighting_switch")).toBe("Lighting switch");
    onRegistryChange?.();
    await vi.waitFor(() => expect(updates).toHaveLength(2));
    expect(updates[1]?.has("lighting_switch")).toBe(false);
    dispose();
    await Promise.resolve();
    expect(stop).toHaveBeenCalledOnce();
  });
});
