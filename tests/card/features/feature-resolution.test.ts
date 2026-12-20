// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { areaControlsForHost } from "../../../src/card/features/ha-feature-host";
import { AreaHubCard } from "../../../src/card/area-hub-card";
import {
  customFeatureTag,
  featureIssue,
} from "../../../src/card/features/feature-resolution";

class TestAreaControls extends HTMLElement {
  get _controls(): string[] {
    return ["light", "fan", "cover-shutter", "cover-blind", "switch"];
  }
}

class TestFeatureHost extends HTMLElement {
  private currentFeatures: unknown[] = [];

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  set features(value: unknown[]) {
    this.currentFeatures = value;
    this.shadowRoot!.replaceChildren();
    const current = value[0] as
      { invalid?: boolean; type?: string } | undefined;
    if (current?.invalid || current?.type === "not-real") {
      const feature = document.createElement("hui-card-feature");
      const root = feature.attachShadow({ mode: "open" });
      const error = document.createElement("hui-error-card") as HTMLElement & {
        _config?: { message: string };
      };
      error._config = {
        message:
          current.type === "not-real"
            ? "Unknown type encountered: not-real"
            : "Invalid controls",
      };
      root.append(error);
      this.shadowRoot!.append(feature);
    }
  }

  get features(): unknown[] {
    return this.currentFeatures;
  }
}

if (!customElements.get("hui-area-controls-card-feature"))
  customElements.define("hui-area-controls-card-feature", TestAreaControls);
if (!customElements.get("hui-card-features"))
  customElements.define("hui-card-features", TestFeatureHost);

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe("feature resolution", () => {
  it("uses the running HA control list without changing saved feature config", () => {
    const feature = { type: "area-controls", title: "Kitchen" };
    expect(areaControlsForHost(feature)).toEqual({
      ...feature,
      controls: ["light", "fan", "cover-shutter", "cover-blind", "switch"],
    });
    expect(feature).not.toHaveProperty("controls");
    const explicit = { type: "area-controls", controls: ["switch", "light"] };
    expect(areaControlsForHost(explicit)).toBe(explicit);
  });

  it("identifies invalid and unknown feature types without rejecting the card", () => {
    expect(featureIssue(null, 1)).toContain("features[1]");
    expect(featureIssue({}, 1)).toContain("features[1].type");
    expect(featureIssue({ type: "not-real" }, 1)).toBeUndefined();
    expect(featureIssue({ type: "custom:nohyphen" }, 1)).toContain("hyphen");
    expect(featureIssue({ type: "toggle" }, 1)).toBeUndefined();
    expect(customFeatureTag({ type: "custom:service-call" })).toBe(
      "service-call",
    );
  });

  it("holds a custom slot pending, reports missing registration, and recovers", async () => {
    vi.useFakeTimers();
    const card = new AreaHubCard();
    card.hass = { states: {}, areas: { kitchen: { name: "Kitchen" } } };
    document.body.append(card);
    card.setConfig({
      area: "kitchen",
      features: [{ type: "custom:late-slice-seven" }],
    });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".slot")?.textContent?.trim()).toBe(
      "",
    );
    expect(card.getGridOptions().rows).toBe(2);

    await vi.advanceTimersByTimeAsync(2000);
    await card.updateComplete;
    expect(
      card.shadowRoot?.querySelector(".feature-error")?.textContent,
    ).toContain("features[0].type");

    customElements.define("late-slice-seven", class extends HTMLElement {});
    await Promise.resolve();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".feature-error")).toBeNull();
    expect(card.shadowRoot?.querySelector("hui-card-features")).not.toBeNull();
    card.remove();
  });

  it("turns HA nested errors into indexed slot errors and clears them on repair", async () => {
    const card = new AreaHubCard();
    card.hass = { states: {}, areas: { kitchen: { name: "Kitchen" } } };
    document.body.append(card);
    card.setConfig({
      area: "kitchen",
      features: [{ type: "area-controls", invalid: true }],
    });
    await vi.waitFor(() =>
      expect(
        card.shadowRoot?.querySelector(".feature-error")?.textContent,
      ).toContain("features[0]: Invalid controls"),
    );
    card.setConfig({ area: "kitchen", features: [{ type: "area-controls" }] });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".feature-error")).toBeNull();
    card.setConfig({ area: "kitchen", features: [{ type: "not-real" }] });
    await vi.waitFor(() =>
      expect(
        card.shadowRoot?.querySelector(".feature-error")?.textContent,
      ).toContain("features[0].type: Unknown type encountered: not-real"),
    );
    card.remove();
  });
});
