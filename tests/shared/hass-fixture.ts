import { vi } from "vitest";

export interface FixtureState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
}

export function stateObject(
  entityId: string,
  state: string,
  attributes: Record<string, unknown> = {},
): FixtureState {
  return { entity_id: entityId, state, attributes };
}

/** A minimal hass with Home Assistant's naming and state formatters. */
export function makeHass(states: FixtureState[] = []) {
  return {
    states: Object.fromEntries(states.map((s) => [s.entity_id, s])),
    areas: { kitchen: { name: "Kitchen" } } as Record<string, unknown>,
    entities: {} as Record<string, unknown>,
    formatEntityName: vi.fn(
      (state: FixtureState, parts?: { type: string; text?: string }[]) => {
        const device = "Kitchen";
        const entity = String(state.attributes.entity_name ?? "Thing");
        if (!parts) return `${device} ${entity}`;
        return parts
          .map((part) =>
            part.type === "entity"
              ? entity
              : part.type === "device"
                ? device
                : (part.text ?? part.type),
          )
          .join(" ");
      },
    ),
    formatEntityState: vi.fn((state: FixtureState) =>
      state.state === "unavailable"
        ? "Unavailable"
        : state.state === "unknown"
          ? "Unknown"
          : state.state === "on"
            ? "On"
            : state.state === "off"
              ? "Off"
              : state.state,
    ),
  };
}
