// @vitest-environment jsdom
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { AreaHubStatus } from "../../src/status/area-hub-status";
import { parseStatusConfig } from "../../src/status/config";
import { resolveRow } from "../../src/status/item-view";
import { renderTemplateValue } from "../../src/shared/template-render";
import { interpretTemplateResult } from "../../src/shared/template-syntax";
import { makeHass, stateObject } from "../shared/hass-fixture";

const type = "custom:area-hub-status";

beforeAll(async () => {
  await import("../../src/status/area-hub-status");
});

// A stand-in for the browser's check: it refuses anything starting with
// "bad" or a negative length, and accepts the rest.
beforeEach(() => {
  vi.stubGlobal("CSS", {
    supports: (property: string, value: string) =>
      property.startsWith("--") ||
      (value !== "initial" &&
        !value.includes(";") &&
        !value.startsWith("bad") &&
        !/^-\d/.test(value)),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  vi.mocked(renderTemplateValue).mockReset();
  vi.mocked(renderTemplateValue).mockImplementation((_hass, template) =>
    interpretTemplateResult(template),
  );
});

const hass = makeHass([
  stateObject("light.a", "on"),
  stateObject("sensor.a", "5"),
]);

function row(config: Record<string, unknown>) {
  return resolveRow(parseStatusConfig({ type, ...config }), hass, {});
}

const problemsOf = (view: ReturnType<typeof row>) =>
  view.problems.map((p) => `${p.path}: ${p.message}`);

describe("feature-scope styles", () => {
  it("accepts every public variable and the standard height, spacing and rounding aliases", () => {
    const view = row({
      style_vars: {
        "--area-hub-status-item-height": "40px",
        "--area-hub-status-gap": "4px",
        "--area-hub-status-border-radius": "8px",
        "--feature-button-spacing": "2px",
        "--feature-border-radius": "4px",
        "--area-hub-status-icon-size": "20px",
        "--area-hub-status-active-background-opacity": "0.5",
        "--area-hub-status-item-border": "1px solid red",
      },
    });
    expect(view.problems).toEqual([]);
    expect(view.hostVars.size).toBe(8);
    expect(view.hostVars.get("--area-hub-status-item-height")).toBe("40px");
  });

  it("drops an invalid value with a warning and keeps the rest", () => {
    const view = row({
      style_vars: {
        "--area-hub-status-active-color": "bad",
        "--area-hub-status-plain-color": "green",
      },
    });
    expect([...view.hostVars]).toEqual([
      ["--area-hub-status-plain-color", "green"],
    ]);
    expect(problemsOf(view)).toEqual([
      'style_vars["--area-hub-status-active-color"]: rendered value is invalid for color',
    ]);
  });

  it("passes unknown names, including unrecognized ones under the reserved prefix, through unchecked", () => {
    const view = row({
      style_vars: {
        "--area-hub-status-future": "bad",
        "--other": "bad",
      },
    });
    expect(view.problems).toEqual([]);
    expect([...view.hostVars.keys()]).toEqual([
      "--area-hub-status-future",
      "--other",
    ]);
  });

  it("warns for a style_vars value that is not a map, and for non-text values", () => {
    expect(problemsOf(row({ style_vars: ["x"] }))).toEqual([
      "style_vars: must be a map of CSS custom-property names to values; it is ignored",
    ]);
    expect(problemsOf(row({ style_vars: "color: red" }))).toHaveLength(1);
    expect(row({ style_vars: null }).problems).toEqual([]);
    expect(
      problemsOf(row({ style_vars: { "--area-hub-status-gap": 4 } })),
    ).toEqual(['style_vars["--area-hub-status-gap"]: value must be a string']);
  });
});

describe("active background opacity", () => {
  const opacity = (value: unknown) =>
    row({
      style_vars: { "--area-hub-status-active-background-opacity": value },
    });

  it.each(["0", "1", "0.5", ".25", "1.0", "var(--x)"])("accepts %s", (v) => {
    expect(opacity(v).problems).toEqual([]);
  });

  it.each(["1.5", "-0.1", "50%", "1e-1", "", "half", "0.5 0.5"])(
    "rejects %s",
    (v) => {
      const view = opacity(v);
      expect(view.hostVars.size).toBe(0);
      expect(view.problems).toHaveLength(1);
    },
  );
});

describe("item-scope styles", () => {
  const rejected = [
    "--area-hub-status-item-height",
    "--area-hub-status-gap",
    "--area-hub-status-border-radius",
    "--feature-height",
    "--feature-button-spacing",
    "--feature-border-radius",
  ];

  it("rejects height, gap, rounding and their aliases on both item types, only for that key", () => {
    const style_vars = {
      ...Object.fromEntries(rejected.map((key) => [key, "8px"])),
      "--area-hub-status-icon-size": "22px",
    };
    vi.stubGlobal("haNunjucks", { env: {} });
    const view = row({
      items: [
        { type: "entity", entity: "light.a", style_vars },
        { type: "template", text: "x", style_vars },
      ],
    });
    for (const item of view.items)
      expect([...item.styleVars]).toEqual([
        ["--area-hub-status-icon-size", "22px"],
      ]);
    expect(problemsOf(view)).toContain(
      'items[0].style_vars["--area-hub-status-gap"]: not allowed at item scope',
    );
    expect(problemsOf(view)).toContain(
      'items[1].style_vars["--feature-height"]: not allowed at item scope',
    );
    expect(view.problems).toHaveLength(12);
    expect(view.hostVars.size).toBe(0);
  });

  it("keeps problems for a hidden item and warns for a map that is not one", () => {
    const view = row({
      items: [
        {
          type: "entity",
          entity: "light.a",
          visibility: [{ condition: "state", entity: "light.a", state: "off" }],
          style_vars: { "--area-hub-status-text-color": "bad" },
        },
        { type: "entity", entity: "light.a", style_vars: 3 },
      ],
    });
    expect(view.items).toHaveLength(1);
    expect(problemsOf(view)).toEqual([
      'items[0].style_vars["--area-hub-status-text-color"]: rendered value is invalid for color',
      "items[1].style_vars: must be a map of CSS custom-property names to values; it is ignored",
    ]);
  });

  it("styles not-found items too", () => {
    const view = row({
      items: [
        {
          type: "entity",
          entity: "light.missing",
          style_vars: { "--area-hub-status-icon-size": "24px" },
        },
      ],
    });
    expect(view.items[0]?.styleVars.get("--area-hub-status-icon-size")).toBe(
      "24px",
    );
  });
});

describe("item_height precedence", () => {
  it("drops feature height values, warns on item_height, and leaves other values", () => {
    const view = row({
      item_height: 40,
      style_vars: {
        "--feature-height": "28px",
        "--area-hub-status-item-height": "bad",
        "--area-hub-status-gap": "2px",
      },
    });
    expect([...view.hostVars]).toEqual([
      ["--area-hub-status-gap", "2px"],
      ["--feature-height", "40px"],
    ]);
    expect(view.problems).toEqual([
      {
        level: "warning",
        path: "item_height",
        message:
          "takes precedence over the height set in style_vars, which is ignored",
      },
    ]);
  });

  it("does not warn when item_height is unset or only other values are set", () => {
    expect(
      row({ item_height: 40, style_vars: { "--area-hub-status-gap": "2px" } })
        .problems,
    ).toEqual([]);
    const unset = row({ style_vars: { "--feature-height": "28px" } });
    expect(unset.problems).toEqual([]);
    expect(unset.hostVars.get("--feature-height")).toBe("28px");
  });

  it("keeps the style height when item_height is invalid", () => {
    const view = row({
      item_height: -1,
      style_vars: { "--feature-height": "28px" },
    });
    expect(view.hostVars.get("--feature-height")).toBe("28px");
  });

  const precedence = (config: Record<string, unknown>) =>
    parseStatusConfig({ type, ...config }).problems.filter((problem) =>
      problem.message.includes("takes precedence"),
    );

  it.each([
    ["a valid value", "28px"],
    ["an invalid value", "bad"],
    ["an empty value", ""],
    ["a templated value", "{{ height }}px"],
  ])("warns once for a height key with %s", (_name, value) => {
    for (const key of ["--feature-height", "--area-hub-status-item-height"])
      expect(
        precedence({ item_height: 40, style_vars: { [key]: value } }),
      ).toHaveLength(1);
    expect(
      precedence({
        item_height: 40,
        style_vars: {
          "--feature-height": value,
          "--area-hub-status-item-height": value,
        },
      }),
    ).toHaveLength(1);
  });

  it("does not warn when item_height is invalid or unset", () => {
    const style_vars = { "--feature-height": "28px" };
    expect(precedence({ item_height: -1, style_vars })).toEqual([]);
    expect(precedence({ item_height: "tall", style_vars })).toEqual([]);
    expect(precedence({ style_vars })).toEqual([]);
  });

  it("gives the dropped keys no warning of their own", () => {
    const view = row({
      item_height: 40,
      style_vars: {
        "--feature-height": "bad",
        "--area-hub-status-item-height": "",
      },
    });
    expect(view.problems.map((p) => p.path)).toEqual(["item_height"]);
  });

  it("leaves the configured map untouched", () => {
    const raw = {
      type,
      item_height: 40,
      style_vars: { "--feature-height": "28px" },
    };
    parseStatusConfig(raw);
    expect(raw.style_vars).toEqual({ "--feature-height": "28px" });
  });
});

describe("templated values", () => {
  const engine = () => vi.stubGlobal("haNunjucks", { env: {} });

  it("renders item templates each update and removes the override when the result is unusable", () => {
    engine();
    let result = "red";
    vi.mocked(renderTemplateValue).mockImplementation(() => result);
    const config = parseStatusConfig({
      type,
      items: [
        {
          type: "entity",
          entity: "light.a",
          style_vars: { "--area-hub-status-active-color": "{{ x }}" },
        },
      ],
    });
    const first = resolveRow(config, hass, {});
    expect(
      first.items[0]?.styleVars.get("--area-hub-status-active-color"),
    ).toBe("red");
    result = "bad";
    const second = resolveRow(config, hass, {});
    expect(second.items[0]?.styleVars.size).toBe(0);
    expect(problemsOf(second)).toEqual([
      'items[0].style_vars["--area-hub-status-active-color"]: rendered value is invalid for color',
    ]);
    result = "";
    expect(problemsOf(resolveRow(config, hass, {}))).toEqual([
      'items[0].style_vars["--area-hub-status-active-color"]: rendered value is empty',
    ]);
  });

  it("turns a throwing template into a warning for that property only", () => {
    engine();
    vi.mocked(renderTemplateValue).mockImplementation((_h, template) => {
      if (template.includes("boom")) throw new Error("boom");
      return "2px";
    });
    const view = row({
      style_vars: {
        "--area-hub-status-gap": "{{ boom }}",
        "--area-hub-status-icon-size": "{{ ok }}",
      },
    });
    expect([...view.hostVars]).toEqual([
      ["--area-hub-status-icon-size", "2px"],
    ]);
    expect(problemsOf(view)).toEqual([
      'style_vars["--area-hub-status-gap"]: template could not be rendered',
    ]);
  });

  it("passes the item's valid entity to its style templates, and none without one", () => {
    engine();
    vi.mocked(renderTemplateValue).mockReturnValue("1px");
    row({
      items: [
        {
          type: "template",
          entity: "sensor.a",
          style_vars: { "--x": "{{ entity }}" },
        },
        {
          type: "entity",
          entity: "light.a",
          style_vars: { "--x": "{{ entity }}" },
        },
        { type: "template", style_vars: { "--x": "{{ 1 }}" } },
        { type: "template", entity: 3, style_vars: { "--x": "{{ 1 }}" } },
      ],
    });
    const contexts = vi
      .mocked(renderTemplateValue)
      .mock.calls.map((call) => call[2]);
    expect(contexts).toEqual([
      { entity: "sensor.a" },
      { entity: "light.a" },
      undefined,
      undefined,
    ]);
  });

  it("lets an entity item's style template use the entity", () => {
    engine();
    vi.mocked(renderTemplateValue).mockImplementation(
      (_hass, _template, vars) =>
        vars?.entity === "light.a" ? "9px" : undefined,
    );
    const view = row({
      items: [
        {
          type: "entity",
          entity: "light.a",
          style_vars: { "--area-hub-status-icon-size": "{{ entity }}" },
        },
      ],
    });
    expect(view.items[0]?.styleVars.get("--area-hub-status-icon-size")).toBe(
      "9px",
    );
  });

  it("uses new values and warnings when a style map is changed in place and set again", () => {
    const style_vars: Record<string, unknown> = {
      "--area-hub-status-gap": "2px",
    };
    const raw = { type, style_vars };
    const before = resolveRow(parseStatusConfig(raw), hass, {});
    expect(before.hostVars.get("--area-hub-status-gap")).toBe("2px");
    style_vars["--area-hub-status-gap"] = "bad";
    style_vars["--area-hub-status-icon-size"] = "20px";
    const after = resolveRow(parseStatusConfig(raw), hass, {});
    expect([...after.hostVars]).toEqual([
      ["--area-hub-status-icon-size", "20px"],
    ]);
    expect(problemsOf(after)).toEqual([
      expect.stringContaining('style_vars["--area-hub-status-gap"]'),
    ]);
  });

  it("skips templated values without a warning while the engine is missing, and keeps static ones", () => {
    vi.mocked(renderTemplateValue).mockReturnValue(undefined);
    const view = row({
      style_vars: {
        "--area-hub-status-gap": "{{ 1 }}px",
        "--area-hub-status-icon-size": "20px",
      },
      items: [
        {
          type: "entity",
          entity: "light.a",
          style_vars: {
            "--area-hub-status-text-color": "{% if 1 %}red{% endif %}",
          },
        },
      ],
    });
    expect(view.problems).toEqual([]);
    expect([...view.hostVars]).toEqual([
      ["--area-hub-status-icon-size", "20px"],
    ]);
    expect(view.items[0]?.styleVars.size).toBe(0);
  });

  it("renders no style templates before hass has states", () => {
    engine();
    const config = parseStatusConfig({
      type,
      style_vars: { "--area-hub-status-gap": "{{ 1 }}px" },
    });
    const view = resolveRow(config, {}, {});
    expect(view.hostVars.size).toBe(0);
    expect(renderTemplateValue).not.toHaveBeenCalled();
  });
});

describe("on the element", () => {
  async function mount(config: Record<string, unknown>) {
    const element = document.createElement("area-hub-status") as AreaHubStatus;
    document.body.append(element);
    element.setConfig({ type, ...config });
    element.hass = hass;
    element.context = { area_id: "kitchen" };
    await element.updateComplete;
    return element;
  }
  const item = (element: Element, index = 0) =>
    element.shadowRoot!.querySelectorAll<HTMLElement>(".item")[index]!;

  it("applies feature values to the host and removes them when the config changes", async () => {
    const element = await mount({
      style_vars: { "--area-hub-status-gap": "2px" },
      items: [{ type: "entity", entity: "light.a" }],
    });
    expect(element.style.getPropertyValue("--area-hub-status-gap")).toBe("2px");
    element.setConfig({ type, items: [{ type: "entity", entity: "light.a" }] });
    element.hass = { ...hass };
    await element.updateComplete;
    expect(element.style.getPropertyValue("--area-hub-status-gap")).toBe("");
  });

  it("lets item_height win over, and then restore, a style height", async () => {
    const element = await mount({
      style_vars: { "--feature-height": "28px" },
      items: [{ type: "entity", entity: "light.a" }],
    });
    expect(element.style.getPropertyValue("--feature-height")).toBe("28px");
    element.setConfig({
      type,
      item_height: 40,
      style_vars: { "--feature-height": "28px" },
      items: [{ type: "entity", entity: "light.a" }],
    });
    element.hass = { ...hass };
    await element.updateComplete;
    expect(element.style.getPropertyValue("--feature-height")).toBe("40px");
    element.setConfig({ type, items: [{ type: "entity", entity: "light.a" }] });
    element.hass = { ...hass };
    await element.updateComplete;
    expect(element.style.getPropertyValue("--feature-height")).toBe("");
  });

  it("applies item values after the item's color so they win, and never injects declarations", async () => {
    const element = await mount({
      items: [
        {
          type: "entity",
          entity: "light.a",
          color: "red",
          style_vars: {
            "--area-hub-status-active-color": "blue",
            "--area-hub-status-icon-size": "20px",
            "--area-hub-status-neutral-background": "transparent; width: 1px",
          },
        },
        { type: "entity", entity: "sensor.a", color: "green" },
      ],
    });
    const styled = item(element, 0);
    expect(styled.classList.contains("active")).toBe(true);
    expect(
      styled.style.getPropertyValue("--area-hub-status-active-color"),
    ).toBe("blue");
    expect(styled.style.getPropertyValue("--area-hub-status-icon-size")).toBe(
      "20px",
    );
    expect(styled.style.width).toBe("");
    expect(
      item(element, 1).style.getPropertyValue("--area-hub-status-plain-color"),
    ).toBe("var(--green-color)");
    expect(
      item(element, 1).style.getPropertyValue("--area-hub-status-icon-size"),
    ).toBe("");
  });

  it("redraws only when a templated style changes", async () => {
    vi.stubGlobal("haNunjucks", { env: {} });
    let result = "red";
    vi.mocked(renderTemplateValue).mockImplementation(() => result);
    const element = await mount({
      items: [
        {
          type: "entity",
          entity: "light.a",
          style_vars: { "--area-hub-status-plain-color": "{{ x }}" },
        },
      ],
    });
    const target = item(element);
    expect(target.style.getPropertyValue("--area-hub-status-plain-color")).toBe(
      "red",
    );
    const spy = vi.spyOn(element, "requestUpdate");
    spy.mockClear();
    element.hass = { ...hass };
    await element.updateComplete;
    // Same resolved value: the element did not render again.
    expect(item(element)).toBe(target);
    result = "blue";
    element.hass = { ...hass };
    await element.updateComplete;
    expect(
      item(element).style.getPropertyValue("--area-hub-status-plain-color"),
    ).toBe("blue");
    result = "bad";
    element.hass = { ...hass };
    await element.updateComplete;
    expect(
      item(element).style.getPropertyValue("--area-hub-status-plain-color"),
    ).toBe("");
    vi.unstubAllGlobals();
  });
});
