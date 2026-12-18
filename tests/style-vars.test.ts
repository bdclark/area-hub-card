// @vitest-environment jsdom

import { renderTemplate } from "ha-nunjucks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AreaHubCard } from "../src/area-hub-card";
import { AreaHubCardEditor } from "../src/area-hub-card-editor";
import { resolveStyleVars } from "../src/style-vars";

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
  vi.mocked(renderTemplate).mockReset();
});

describe("per-card styling", () => {
  it("checks static CSS once per configuration while templates follow every state update", () => {
    vi.mocked(renderTemplate).mockImplementation(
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
    expect(renderTemplate).toHaveBeenCalledTimes(3);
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
      const good = resolveStyleVars(
        { area: "kitchen", style_vars: { [key]: valid } },
        {},
      );
      expect(good.values.get(key)).toBe(valid);
      expect(good.warnings).toEqual([]);
      expect(CSS.supports).toHaveBeenCalledWith(property, valid);

      const bad = resolveStyleVars(
        { area: "kitchen", style_vars: { [key]: invalid } },
        {},
      );
      expect(bad.values.has(key)).toBe(false);
      expect(bad.warnings[0]).toContain(`style_vars["${key}"]`);
      expect(CSS.supports).toHaveBeenCalledWith(property, invalid);
    }
  });

  it("accepts variable references and unrelated custom properties, but skips bad entries", () => {
    const result = resolveStyleVars(
      {
        area: "kitchen",
        style_vars: {
          "--area-hub-card-primary-color": "var(--accent-color)",
          "--area-hub-card-icon-size": "calc(var(--tile-size) + 4px)",
          "--feature-height": "56px",
          "-- bad": "red",
          "--wrong-value": 5,
          "--area-hub-card-border-color": "  ",
        },
      },
      {},
    );
    expect([...result.values]).toEqual([
      ["--area-hub-card-primary-color", "var(--accent-color)"],
      ["--area-hub-card-icon-size", "calc(var(--tile-size) + 4px)"],
      ["--feature-height", "56px"],
    ]);
    expect(result.warnings).toHaveLength(3);
  });

  it("passes rendered scalars through only when their target accepts them", () => {
    vi.mocked(renderTemplate)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(600 as unknown as string)
      .mockReturnValueOnce(Number.POSITIVE_INFINITY as unknown as string);
    const result = resolveStyleVars(
      {
        area: "kitchen",
        style_vars: {
          "--feature-enabled": "{{ False }}",
          "--area-hub-card-primary-font-weight": "{{ 600 }}",
          "--area-hub-card-icon-size": "{{ infinity }}",
        },
      },
      {},
    );
    expect(result.values.get("--feature-enabled")).toBe("false");
    expect(result.values.get("--area-hub-card-primary-font-weight")).toBe(
      "600",
    );
    expect(result.values.has("--area-hub-card-icon-size")).toBe(false);
  });

  it("restores quotes escaped by the template engine before checking a card property", () => {
    vi.mocked(CSS.supports).mockImplementation(
      (property: string, value?: string) =>
        property.startsWith("--") ||
        (property === "background" && value === 'url("/local/a.png")'),
    );
    vi.mocked(renderTemplate).mockReturnValue("url(&quot;/local/a.png&quot;)");
    const result = resolveStyleVars(
      {
        area: "kitchen",
        style_vars: {
          "--area-hub-card-background": '{{ "url(\\"/local/a.png\\")" }}',
        },
      },
      {},
    );
    expect(result.values.get("--area-hub-card-background")).toBe(
      'url("/local/a.png")',
    );
    expect(result.warnings).toEqual([]);
  });

  it("restores escaped characters in unrelated custom properties", () => {
    vi.mocked(renderTemplate)
      .mockReturnValueOnce("&#39;Roboto&#39;, sans-serif")
      .mockReturnValueOnce("a &amp; b &lt;c&gt; &amp;lt;")
      .mockReturnValueOnce("calc(100% - 4px)");
    const result = resolveStyleVars(
      {
        area: "kitchen",
        style_vars: {
          "--my-font": "{{ font }}",
          "--my-text": "{{ text }}",
          "--my-size": "{{ size }}",
        },
      },
      {},
    );
    expect([...result.values]).toEqual([
      ["--my-font", "'Roboto', sans-serif"],
      // A single pass keeps an expression's literal "&lt;" intact.
      ["--my-text", "a & b <c> &lt;"],
      ["--my-size", "calc(100% - 4px)"],
    ]);
    expect(result.warnings).toEqual([]);
  });

  it("leaves templates unrendered and silent until the template engine is ready", () => {
    vi.stubGlobal("haNunjucks", undefined);
    const result = resolveStyleVars(
      {
        area: "kitchen",
        style_vars: {
          "--area-hub-card-border-color": "{{ states('sensor.source') }}",
          "--feature-height": "56px",
        },
      },
      { states: {} },
    );
    expect([...result.values]).toEqual([["--feature-height", "56px"]]);
    expect(result.warnings).toEqual([]);
    expect(renderTemplate).not.toHaveBeenCalled();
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
    vi.mocked(renderTemplate).mockImplementation((hass) =>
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
    expect(renderTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ states: expect.any(Object) }),
      template,
      undefined,
      false,
    );
  });

  it.each([
    "{{\n 'red' if is_state('binary_sensor.light', 'on') else None\n}}",
    "{%\n if is_state('binary_sensor.light', 'on')\n%}red{% endif %}",
  ])(
    "renders multiline templates and removes stale values when state changes: %s",
    (template) => {
      // Model the dependency's single-line detection so this fails if its default
      // validation is accidentally enabled again. The live HA check uses the engine.
      vi.mocked(renderTemplate).mockImplementation(
        (hass, source, _context, validate = true) => {
          if (validate && !/{{.*?}}|{%.*?%}/.test(source)) return source;
          return hass.states["binary_sensor.light"]?.state === "on"
            ? "red"
            : "";
        },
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
    vi.mocked(renderTemplate)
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
