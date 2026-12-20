// @vitest-environment jsdom
import { afterAll, describe, expect, it, vi } from "vitest";

vi.unmock("../../src/shared/template-render");
vi.unmock("ha-nunjucks");
// The real package polls for a connected HA root. These renderer tests exercise
// its environment directly without starting a Home Assistant connection.
vi.hoisted(() => vi.useFakeTimers());

import { renderTemplate } from "ha-nunjucks";
import {
  interpretTemplateResult,
  isTemplateEngineReady,
  renderTemplateValue,
} from "../../src/shared/template-render";
import { resolveCardStyleVars } from "../../src/card/style-schema";

const hass = {
  states: {
    "sensor.source": { state: "on", attributes: {} },
  },
} as unknown as Parameters<typeof renderTemplate>[0];

afterAll(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

it("preserves CSS escapes that the real package HTML-escapes", () => {
  const template = String.raw`{{ '"\\e001"' }}`;
  expect(renderTemplate(hass, template)).toBe("&quot;&#92;e001&quot;");
  const result = resolveCardStyleVars(
    { area: "kitchen", style_vars: { "--glyph": template } },
    hass,
  );
  expect(result.values.get("--glyph")).toBe(String.raw`"\e001"`);
  expect(result.warnings).toEqual([]);
});

it.each([
  ['url("/local/a&amp;b.png"){{ "" }}', 'url("/local/a&amp;b.png")'],
  [
    String.raw`{{ 'url("/local/a&amp;b.png")' | safe }}`,
    'url("/local/a&amp;b.png")',
  ],
  [
    '&lt; &gt; &quot; &#39; &#92; &amp;{{ "" }}',
    "&lt; &gt; &quot; &#39; &#92; &amp;",
  ],
  ['{{ "&lt;" }}', "&lt;"],
  ['{% set font = "Roboto" %}{{ font }}', "Roboto"],
  [String.raw`{{ 'a & b <c> "d"' }}`, 'a & b <c> "d"'],
])("preserves CSS text when rendering %s", (template, expected) => {
  const result = resolveCardStyleVars(
    { area: "kitchen", style_vars: { "--text": template } },
    hass,
  );
  expect(result.values.get("--text")).toBe(expected);
  expect(result.warnings).toEqual([]);
});

it("validates expression-generated background quotes as CSS", () => {
  const result = resolveCardStyleVars(
    {
      area: "kitchen",
      style_vars: {
        "--area-hub-card-background": String.raw`{{ 'url("/local/a.png")' }}`,
      },
    },
    hass,
  );
  expect(result.values.get("--area-hub-card-background")).toBe(
    'url("/local/a.png")',
  );
  expect(result.warnings).toEqual([]);
});

it("preserves entity references in literal SVG data URLs", () => {
  const value = `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'><text>A&amp;B</text></svg>")`;
  expect(renderTemplateValue(hass, `${value}{{ '' }}`)).toBe(value);
});

it("keeps HA helpers, filters and state-object access current", () => {
  const template = `{{ states('sensor.source') | upper }} {{ _states.sensor.source.state }} {{ hass.states['sensor.source'].state }} {{ is_state('sensor.source', 'on') }}`;
  expect(renderTemplateValue(hass, template)).toBe("ON on on true");
  const next = {
    ...hass,
    states: {
      ...hass.states,
      "sensor.source": { ...hass.states["sensor.source"]!, state: "off" },
    },
  };
  expect(renderTemplateValue(next, template)).toBe("OFF off off false");
});

it.each([
  ["{{ None }}", ""],
  ["{{ missing }}", ""],
  ["{{ true }}", true],
  ["{{ false }}", false],
  ["{{ 56 }}px", "56px"],
  ["{{\n 'red' if is_state('sensor.source', 'on') else None\n}}", "red"],
])("preserves package result handling for %s", (template, expected) => {
  expect(renderTemplateValue(hass, template)).toBe(expected);
  expect(renderTemplateValue(hass, template)).toBe(
    renderTemplate(hass, template, undefined, false),
  );
});

it("leaves other consumers' autoescaping intact after successful and failed renders", () => {
  const template = String.raw`{{ '"\\e001"' }}`;
  const before = renderTemplate(hass, template);
  expect(renderTemplateValue(hass, template)).toBe(String.raw`"\e001"`);
  expect(renderTemplate(hass, template)).toBe(before);
  expect(() => renderTemplateValue(hass, "{{ broken( }}")).toThrow();
  expect(renderTemplate(hass, template)).toBe(before);
});

it("omits templates silently when the engine is absent and recovers when restored", () => {
  vi.stubGlobal("haNunjucks", undefined);
  try {
    expect(isTemplateEngineReady()).toBe(false);
    const result = resolveCardStyleVars(
      {
        area: "kitchen",
        style_vars: { "--text": "{{ 56 }}px", "--static": "12px" },
      },
      hass,
    );
    expect([...result.values]).toEqual([["--static", "12px"]]);
    expect(result.warnings).toEqual([]);
  } finally {
    vi.unstubAllGlobals();
  }
  expect(isTemplateEngineReady()).toBe(true);
  expect(renderTemplateValue(hass, "{{ 56 }}px")).toBe("56px");
});

it("interprets rendered text consistently", () => {
  expect(interpretTemplateResult("  text \n")).toBe("text");
  for (const empty of ["None", "null", "undefined", " None ", ""])
    expect(interpretTemplateResult(empty)).toBe("");
  expect(interpretTemplateResult(" True ")).toBe(true);
  expect(interpretTemplateResult("FALSE")).toBe(false);
  expect(interpretTemplateResult("yes")).toBe("yes");
  expect(interpretTemplateResult("0")).toBe("0");
  expect(interpretTemplateResult("none")).toBe("none");
});

it("exposes optional context variables without letting them replace hass", () => {
  expect(
    renderTemplateValue(hass, "{{ entity }}", { entity: "sensor.source" }),
  ).toBe("sensor.source");
  expect(
    renderTemplateValue(hass, "{{ states(entity) }}", {
      entity: "sensor.source",
    }),
  ).toBe("on");
  expect(
    renderTemplateValue(hass, "{{ hass.states | length }}", { hass: {} }),
  ).toBe("1");
  expect(renderTemplateValue(hass, "{{ entity }}")).toBe("");
});

/** Counts how many times a states object is enumerated. */
function countedStates(states: Record<string, unknown>) {
  const counter = { builds: 0 };
  const proxy = new Proxy(states, {
    ownKeys(target) {
      counter.builds++;
      return Reflect.ownKeys(target);
    },
  });
  return { counter, proxy };
}

const withStates = (states: object) =>
  ({ ...hass, states }) as unknown as typeof hass;

describe("per-domain state map", () => {
  const template = "{{ _states.sensor.source.state }}";

  it("is built once for repeated renders of one states object", () => {
    const { counter, proxy } = countedStates(hass.states);
    const current = withStates(proxy);
    expect(renderTemplateValue(current, template)).toBe("on");
    expect(renderTemplateValue(current, `${template}!`)).toBe("on!");
    expect(counter.builds).toBe(1);
  });

  it("sees a new state after states is replaced", () => {
    const first = withStates({
      "sensor.source": { state: "on", attributes: {} },
    });
    expect(renderTemplateValue(first, template)).toBe("on");
    const next = withStates({
      ...first.states,
      "sensor.source": { state: "off", attributes: {} },
      "sensor.added": { state: "1", attributes: {} },
    });
    expect(renderTemplateValue(next, template)).toBe("off");
    expect(renderTemplateValue(next, "{{ _states.sensor.added.state }}")).toBe(
      "1",
    );
    expect(renderTemplateValue(first, "{{ _states.sensor.added.state }}")).toBe(
      "",
    );
  });

  it("is never built for a template that does not use it", () => {
    const { counter, proxy } = countedStates(hass.states);
    const current = withStates(proxy);
    expect(renderTemplateValue(current, "{{ states('sensor.source') }}")).toBe(
      "on",
    );
    expect(counter.builds).toBe(0);
  });

  it("groups entities by domain and skips malformed ids", () => {
    const current = withStates({
      "light.a": { state: "on" },
      "light.b": { state: "off" },
      "sensor.c": { state: "5" },
      broken: { state: "x" },
      "sensor.": { state: "y" },
    });
    expect(
      renderTemplateValue(
        current,
        "{% for domain, entities in _states %}{{ domain }}:{{ entities | length }};{% endfor %}",
      ),
    ).toBe("light:2;sensor:1;");
  });

  it("is shared by different hass objects holding the same states", () => {
    const { counter, proxy } = countedStates(hass.states);
    const a = withStates(proxy);
    const b = { ...a, language: "de" };
    expect(renderTemplateValue(a, template)).toBe("on");
    expect(renderTemplateValue(b, template)).toBe("on");
    expect(counter.builds).toBe(1);
  });

  it("cannot be changed by a template, so renders stay independent", () => {
    const current = withStates({
      "sensor.source": { state: "on", attributes: {} },
    });
    try {
      renderTemplateValue(
        current,
        "{% set _ = _states.sensor.__setitem__('x', 1) %}",
      );
    } catch {
      // Whether the engine rejects the call is irrelevant to the guarantee.
    }
    expect(renderTemplateValue(current, "{{ _states.sensor | length }}")).toBe(
      "1",
    );
  });
});
