import { describe, expect, it } from "vitest";
import { narrowHass } from "../../src/shared/hass";
import {
  defaultTemplateIcon,
  defaultTemplateName,
  notFoundIcon,
  templateIdentity,
} from "../../src/status/identity";
import { makeHass, stateObject } from "../shared/hass-fixture";

const hass = narrowHass(
  makeHass([stateObject("light.a", "on", { entity_name: "Lamp" })]),
)!;

describe("template identity", () => {
  it("takes the icon and name from an entity that has a state", () => {
    const identity = templateIdentity(hass, "light.a");
    expect(identity.source).toBe("entity");
    if (identity.source !== "entity") return;
    expect(identity.entityId).toBe("light.a");
    expect(identity.state.entity_id).toBe("light.a");
    expect(identity.name).toBe("Kitchen Lamp");
  });

  it("uses the not-found icon and the entity ID for a missing entity", () => {
    expect(templateIdentity(hass, "light.gone")).toEqual({
      source: "not-found",
      entityId: "light.gone",
      icon: notFoundIcon,
      name: "light.gone",
    });
  });

  it("uses its own icon and name without an entity", () => {
    expect(templateIdentity(hass, undefined)).toEqual({
      source: "none",
      icon: defaultTemplateIcon,
      name: defaultTemplateName,
    });
  });

  it("reads an entity as not found before states load", () => {
    expect(templateIdentity(undefined, "light.a").source).toBe("not-found");
    expect(templateIdentity(undefined, undefined).source).toBe("none");
  });
});
