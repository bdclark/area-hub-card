import { expect, type Page } from "@playwright/test";
import type { Session } from "../../dev/ha/session.ts";

export interface EditorDashboard {
  views: { sections: { cards: Record<string, unknown>[] }[] }[];
  [key: string]: unknown;
}

export function featureDashboard(session: Session, position = "bottom") {
  const dashboard = structuredClone(session.editorConfig) as EditorDashboard;
  const card = dashboard.views[0]!.sections[0]!.cards[0]!;
  Object.assign(card, {
    features_position: position,
    tap_action: {
      action: "navigate",
      navigation_path: `/${session.lab}/actions`,
    },
    alert_classes: [],
    icon_state_entity: "sensor.harness_temperature_a",
    style_vars: {
      "--area-hub-card-border-color":
        "{{ 'red' if is_state('light.harness_light', 'on') else None }}",
    },
    grid_options: { columns: position === "inline" ? 12 : 6, rows: "auto" },
    features: [
      { type: "area-controls", controls: ["light", "switch"] },
      customRow("light", "Light"),
      customRow("switch", "Switch"),
    ],
  });
  return { dashboard, card };
}

function customRow(domain: string, label: string) {
  const entity = `${domain}.harness_${domain}`;
  return {
    type: "custom:service-call",
    entries: [
      {
        type: "button",
        entity_id: entity,
        value_attribute: "state",
        label: `${label} {{ value }}`,
        icon: `mdi:${domain === "light" ? "lightbulb" : "power-socket-us"}`,
        styles: ":host { --color: var(--primary-color); }",
        tap_action: {
          action: "perform-action",
          perform_action: `${domain}.toggle`,
          target: { entity_id: entity },
        },
      },
    ],
  };
}

interface HarnessHass {
  callWS(message: Record<string, unknown>): Promise<unknown>;
  callService(
    domain: string,
    service: string,
    data: Record<string, unknown>,
  ): Promise<unknown>;
  states: Record<string, { state: string }>;
}

export async function setFixtureState(page: Page, state: "on" | "off") {
  await page.evaluate(async (state) => {
    const { hass } = document.querySelector("home-assistant") as HTMLElement & {
      hass: HarnessHass;
    };
    await hass.callService("input_boolean", `turn_${state}`, {
      entity_id: [
        "input_boolean.harness_light",
        "input_boolean.harness_switch",
      ],
    });
  }, state);
  for (const domain of ["light", "switch"])
    await expectFixtureState(page, `${domain}.harness_${domain}`, state);
}

export async function expectFixtureState(
  page: Page,
  entity: string,
  state: string,
) {
  await expect
    .poll(() =>
      page.evaluate((entity) => {
        const { hass } = document.querySelector(
          "home-assistant",
        ) as HTMLElement & { hass: HarnessHass };
        return hass.states[entity]?.state;
      }, entity),
    )
    .toBe(state);
}

export async function savedDashboard(page: Page, session: Session) {
  // Reload can finish before HA has authenticated and assigned its hass object.
  await page.waitForFunction(() => {
    const root = document.querySelector("home-assistant") as
      (HTMLElement & { hass?: HarnessHass }) | null;
    return typeof root?.hass?.callWS === "function";
  });
  return page.evaluate(async (dashboard) => {
    const { hass } = document.querySelector("home-assistant") as HTMLElement & {
      hass: HarnessHass;
    };
    return (await hass.callWS({
      type: "lovelace/config",
      url_path: dashboard,
    })) as EditorDashboard;
  }, session.dashboard);
}
