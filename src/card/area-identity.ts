import { AreaHubConfig } from "./config";
import type { Hass } from "../shared/hass";
import { isRecord } from "../shared/is-record";

export type AreaIdentity =
  | { status: "pending" }
  | { status: "missing" }
  | { status: "ready"; name: string; icon: string };

export function resolveAreaIdentity(
  config: AreaHubConfig,
  hass: Hass | undefined,
): AreaIdentity {
  if (!hass?.areas) {
    return { status: "pending" };
  }

  const area = hass.areas[config.area];
  if (!isRecord(area) || typeof area.name !== "string" || !area.name.trim()) {
    return { status: "missing" };
  }

  return {
    status: "ready",
    name: config.name?.trim() ? config.name : area.name,
    icon: config.icon?.trim()
      ? config.icon
      : typeof area.icon === "string" && area.icon.trim()
        ? area.icon
        : "mdi:texture-box",
  };
}
