// @vitest-environment jsdom

import { renderTemplateValue } from "../../src/shared/template-render";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AreaHubCard } from "../../src/card/area-hub-card";
import { AreaHubCardEditor } from "../../src/card/editor/area-hub-card-editor";
import { prepareCardStyleVars } from "../../src/card/style-schema";

const validValues: Record<string, [string, string, string]> = {
  "--area-hub-card-primary-font-size": ["font-size", "16px", "red"],
  "--area-hub-card-primary-font-weight": ["font-weight", "600", "not-a-weight"],
  "--area-hub-card-primary-color": ["color", "#0088cc", "16px"],
  "--area-hub-card-secondary-font-size": ["font-size", "13px", "red"],
  "--area-hub-card-secondary-font-weight": [
    "font-weight",
    "500",
    "not-a-weight",
  ],
  "--area-hub-card-secondary-color": ["color", "green", "16px"],
  "--area-hub-card-icon-size": ["width", "30px", "red"],
  "--area-hub-card-icon-container-size": ["width", "42px", "red"],
  "--area-hub-card-icon-container-border-radius": [
    "border-radius",
    "50%",
    "red",
  ],
  "--area-hub-card-main-row-min-height": ["min-height", "64px", "red"],
  "--area-hub-card-background": [
    "background",
    "linear-gradient(red, blue)",
    "not-a-background",
  ],
  "--area-hub-card-border-color": ["border-color", "red", "16px"],
};

beforeEach(() => {
  vi.stubGlobal("CSS", {
    supports: vi.fn((property: string, value: string) => {
      if (property.startsWith("--"))
        return /^--[A-Za-z_][\w-]*$/.test(property);
      if (value.includes("var(")) return true;
      return Object.values(validValues).some(
        ([expectedProperty, valid]) =>
          property === expectedProperty && value === valid,
      );
    }),
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.mocked(renderTemplateValue).mockReset();
});

describe("per-card styling", () => {
  it("checks static CSS once per configuration while templates follow every state update", () => {
    vi.mocked(renderTemplateValue).mockImplementation(
      (hass) => hass.states["sensor.source"]?.state ?? "",
    );
    const card = new AreaHubCard();
    const config = {
      area: "kitchen",
      style_vars: {
        "--area-hub-card-primary-font-size": "16px",
        "--area-hub-card-border-color": "{{ states('sensor.source') }}",
      },
    };
    card.setConfig(config);
    for (const state of ["red", "", "red"]) {
      card.hass = { states: { "sensor.source": { state } } };
      expect(card.style.getPropertyValue("--area-hub-card-border-color")).toBe(
        state,
      );
      expect(
        card.style.getPropertyValue("--area-hub-card-primary-font-size"),
      ).toBe("16px");
    }
    const calls = vi.mocked(CSS.supports).mock.calls;
    expect(calls.filter(([key]) => key.startsWith("--"))).toHaveLength(2);
    expect(calls.filter(([key]) => key === "font-size")).toHaveLength(1);
    expect(renderTemplateValue).toHaveBeenCalledTimes(3);
    config.style_vars["--area-hub-card-primary-font-size"] = "red";
    card.setConfig(config);
    expect(
      card.style.getPropertyValue("--area-hub-card-primary-font-size"),
    ).toBe("");
  });

  it("reuses static editor diagnostics across HA updates and refreshes them on YAML repair", async () => {
    const editor = new AreaHubCardEditor();
    document.body.append(editor);
    editor.setConfig({
      area: "kitchen",
      style_vars: { "--area-hub-card-icon-size": "red" },
    });
    await editor.updateComplete;
    const checked = vi.mocked(CSS.supports).mock.calls.length;
    for (let i = 0; i < 3; i++) {
      editor.hass = { states: {} };
      await editor.updateComplete;
    }
    expect(CSS.supports).toHaveBeenCalledTimes(checked);
    expect(editor.shadowRoot!.textContent).toContain("invalid for width");
    editor.setConfig({
      area: "kitchen",
      style_vars: { "--area-hub-card-icon-size": "30px" },
    });
    await editor.updateComplete;
    expect(editor.shadowRoot!.textContent).not.toContain("invalid for width");
  });
  it("checks every public property against its consuming CSS property", () => {
    for (const [key, [property, valid, invalid]] of Object.entries(
      validValues,
    )) {
      const good = prepareCardStyleVars({ [key]: valid }).resolve({});
      expect(good.values.get(key)).toBe(valid);
      expect(good.warnings).toEqual([]);
      expect(CSS.supports).toHaveBeenCalledWith(property, valid);

      const bad = prepareCardStyleVars({ [key]: invalid }).resolve({});
      expect(bad.values.has(key)).toBe(false);
      expect(bad.warnings[0]).toContain(`style_vars["${key}"]`);
      expect(CSS.supports).toHaveBeenCalledWith(property, invalid);
    }
  });

  it("accepts variable references and unrelated custom properties, but skips bad entries", () => {
    const result = prepareCardStyleVars({
      "--area-hub-card-primary-color": "var(--accent-color)",
      "--area-hub-card-icon-size": "calc(var(--tile-size) + 4px)",
      "--feature-height": "56px",
      "-- bad": "red",
      "--wrong-value": 5,
      "--area-hub-card-border-color": "  ",
    }).resolve({});
    expect([...result.values]).toEqual([
      ["--area-hub-card-primary-color", "var(--accent-color)"],
      ["--area-hub-card-icon-size", "calc(var(--tile-size) + 4px)"],
      ["--feature-height", "56px"],
    ]);
    expect(result.warnings).toHaveLength(3);
  });

  it.each(["0", "1", "0.5", ".25", "1.0", "var(--tint, 0.2)", "env(tint)"])(
    "accepts active background opacity %s",
    (value) => {
      const key = "--area-hub-card-active-background-opacity";
      const result = prepareCardStyleVars({ [key]: value }).resolve({});
      expect(result.values.get(key)).toBe(value);
      expect(result.warnings).toEqual([]);
    },
  );

  it.each(["1.5", "-0.1", "50%", "1e-1", "half", "0.5 0.5"])(
    "rejects active background opacity %s",
    (value) => {
      const key = "--area-hub-card-active-background-opacity";
      const result = prepareCardStyleVars({ [key]: value }).resolve({});
      expect(result.values.has(key)).toBe(false);
      expect(result.warnings).toEqual([
        `style_vars["${key}"]: value must be a plain number from 0 through 1`,
      ]);
    },
  );

  it("removes invalid or empty opacity template results and recovers on the next valid value", () => {
    const key = "--area-hub-card-active-background-opacity";
    vi.mocked(renderTemplateValue).mockImplementation(
      (hass) => hass.states["sensor.opacity"]?.state,
    );
    const card = new AreaHubCard();
    card.setConfig({
      area: "kitchen",
      style_vars: { [key]: "{{ states('sensor.opacity') }}" },
    });
    for (const value of ["0.35", "2", "", "0", "1"]) {
      card.hass = { states: { "sensor.opacity": { state: value } } };
      expect(card.style.getPropertyValue(key)).toBe(value === "2" ? "" : value);
    }
    card.setConfig({ area: "kitchen" });
    expect(card.style.getPropertyValue(key)).toBe("");
  });

  it("passes rendered scalars through only when their target accepts them", () => {
    vi.mocked(renderTemplateValue)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(600 as unknown as string)
      .mockReturnValueOnce(Number.POSITIVE_INFINITY as unknown as string);
    const result = prepareCardStyleVars({
      "--feature-enabled": "{{ False }}",
      "--area-hub-card-primary-font-weight": "{{ 600 }}",
      "--area-hub-card-icon-size": "{{ infinity }}",
    }).resolve({});
    expect(result.values.get("--feature-enabled")).toBe("false");
    expect(result.values.get("--area-hub-card-primary-font-weight")).toBe(
      "600",
    );
    expect(result.values.has("--area-hub-card-icon-size")).toBe(false);
  });

  it("rejects a malformed top-level map but keeps bad individual entries local", () => {
    const card = new AreaHubCard();
    expect(() => card.setConfig({ area: "kitchen", style_vars: [] })).toThrow(
      "style_vars",
    );
    expect(() =>
      card.setConfig({ area: "kitchen", style_vars: { "--bad": 5 } }),
    ).not.toThrow();
  });

  it("replaces and removes instance overrides as template state changes", async () => {
    const template =
      "{{ 'red' if is_state('binary_sensor.light', 'on') else None }}";
    vi.mocked(renderTemplateValue).mockImplementation((hass) =>
      hass.states["binary_sensor.light"]?.state === "on" ? "red" : "",
    );
    const a = new AreaHubCard();
    const b = new AreaHubCard();
    document.body.append(a, b);
    a.setConfig({
      area: "kitchen",
      style_vars: { "--area-hub-card-border-color": template },
    });
    b.setConfig({ area: "kitchen" });
    const state = (value: string) => ({
      areas: { kitchen: { name: "Kitchen" } },
      states: { "binary_sensor.light": { state: value } },
    });
    a.hass = state("on");
    b.hass = state("on");
    await Promise.all([a.updateComplete, b.updateComplete]);
    expect(a.style.getPropertyValue("--area-hub-card-border-color")).toBe(
      "red",
    );
    expect(b.style.getPropertyValue("--area-hub-card-border-color")).toBe("");

    a.hass = state("off");
    expect(a.style.getPropertyValue("--area-hub-card-border-color")).toBe("");
    a.hass = state("on");
    expect(a.style.getPropertyValue("--area-hub-card-border-color")).toBe(
      "red",
    );
    a.setConfig({ area: "kitchen" });
    expect(a.style.getPropertyValue("--area-hub-card-border-color")).toBe("");
    expect(renderTemplateValue).toHaveBeenCalledWith(
      expect.objectContaining({ states: expect.any(Object) }),
      template,
    );
  });

  it.each([
    "{{\n 'red' if is_state('binary_sensor.light', 'on') else None\n}}",
    "{%\n if is_state('binary_sensor.light', 'on')\n%}red{% endif %}",
  ])(
    "renders multiline templates and removes stale values when state changes: %s",
    (template) => {
      vi.mocked(renderTemplateValue).mockImplementation((hass) =>
        hass.states["binary_sensor.light"]?.state === "on" ? "red" : "",
      );
      const card = new AreaHubCard();
      const config = {
        area: "kitchen",
        style_vars: {
          "--area-hub-card-border-color": template,
          "--feature-height": "56px",
        },
      };
      card.setConfig(config);
      for (const state of ["on", "off", "on"]) {
        card.hass = { states: { "binary_sensor.light": { state } } };
        expect(
          card.style.getPropertyValue("--area-hub-card-border-color"),
        ).toBe(state === "on" ? "red" : "");
        expect(card.style.getPropertyValue("--feature-height")).toBe("56px");
      }
      expect(config.style_vars["--area-hub-card-border-color"]).toBe(template);
    },
  );

  it("keeps rendering after template errors and rejects card-owned booleans", async () => {
    vi.mocked(renderTemplateValue)
      .mockReturnValueOnce(true)
      .mockImplementationOnce(() => {
        throw new Error("bad template");
      });
    const card = new AreaHubCard();
    document.body.append(card);
    card.hass = { areas: { kitchen: { name: "Kitchen" } }, states: {} };
    card.setConfig({
      area: "kitchen",
      style_vars: {
        "--area-hub-card-primary-color": "{{ True }}",
        "--area-hub-card-border-color": "{{ broken }}",
        "--feature-height": "56px",
      },
    });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("ha-card")).not.toBeNull();
    expect(card.style.getPropertyValue("--area-hub-card-primary-color")).toBe(
      "",
    );
    expect(card.style.getPropertyValue("--area-hub-card-border-color")).toBe(
      "",
    );
    expect(card.style.getPropertyValue("--feature-height")).toBe("56px");
  });

  it("shows field warnings without changing the configured map", async () => {
    const editor = new AreaHubCardEditor();
    const config = {
      area: "kitchen",
      style_vars: {
        "--area-hub-card-primary-color": "16px",
        "-- bad": "red",
        "--feature-height": 56,
      },
    };
    document.body.append(editor);
    editor.setConfig(config);
    await editor.updateComplete;
    const warnings = [
      ...(editor.shadowRoot?.querySelectorAll('[role="alert"]') ?? []),
    ].map((item) => item.textContent ?? "");
    expect(warnings).toHaveLength(3);
    expect(warnings.join(" ")).toContain(
      'style_vars["--area-hub-card-primary-color"]',
    );
    expect(warnings.join(" ")).toContain('style_vars["-- bad"]');
    expect(warnings.join(" ")).toContain('style_vars["--feature-height"]');
    expect(config.style_vars["--area-hub-card-primary-color"]).toBe("16px");
  });
});
