import { AreaHubConfig } from "./config";
import { type Hass, areaNameOf, areaOf, nonblankText } from "../shared/hass";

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

  const area = areaOf(hass, config.area);
  const name = areaNameOf(hass, config.area);
  if (!area || !name) {
    return { status: "missing" };
  }

  return {
    status: "ready",
    name: nonblankText(config.name) ?? name,
    icon:
      nonblankText(config.icon) ?? nonblankText(area.icon) ?? "mdi:texture-box",
  };
}
