// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  interpretTemplateResult,
  renderTemplateValue,
} from "../../../src/shared/template-render";
import { parseTemplateItem } from "../../../src/status/template/template-item-config";
import {
  previewTemplateFields,
  templateFieldDefaults,
} from "../../../src/status/editor/template-preview";
import { makeHass, stateObject } from "../../shared/hass-fixture";

/** What the fake engine returns for a template; an Error is a render failure. */
let outputs: Record<string, string | Error> = {};

beforeEach(() => {
  outputs = {};
  vi.stubGlobal("haNunjucks", { env: {} });
  vi.mocked(renderTemplateValue).mockReset();
  vi.mocked(renderTemplateValue).mockImplementation((_hass, template) => {
    const output = outputs[template];
    if (output === undefined) throw new Error(`no fake output for ${template}`);
    if (output instanceof Error) throw output;
    return interpretTemplateResult(output);
  });
  return () => vi.unstubAllGlobals();
});

const hass = makeHass([stateObject("light.a", "on")]);
const preview = (item: Record<string, unknown>, source = hass) =>
  previewTemplateFields(
    parseTemplateItem({ type: "template", ...item }, 0),
    source,
  );

describe("template previews", () => {
  it("shows nothing for a field that is not set", () => {
    expect(preview({})).toEqual({});
  });

  it("shows nothing for a field with an invalid value; its warning explains it", () => {
    expect(preview({ icon: false, name: [{ type: "area" }] })).toEqual({});
  });

  it("shows nothing while the engine is unavailable", () => {
    vi.stubGlobal("haNunjucks", undefined);
    expect(preview({ text: "{{ 1 }}", active: "{{ 1 }}" })).toEqual({});
  });

  it("shows each rendered result", () => {
    outputs = {
      "{{ i }}": "mdi:star",
      "{{ n }}": "Door",
      "{{ c }}": "red",
      "{{ t }}": "7",
    };
    expect(
      preview({
        icon: "{{ i }}",
        name: "{{ n }}",
        color: "{{ c }}",
        text: "{{ t }}",
      }),
    ).toEqual({
      icon: "Result: mdi:star",
      name: "Result: Door",
      color: expect.stringMatching(/^Result: .*red/),
      text: "Result: 7",
    });
  });

  it("shows a literal as it will be used", () => {
    expect(preview({ icon: "mdi:home", name: "Door", text: "Hi" })).toEqual({
      icon: "Result: mdi:home",
      name: "Result: Door",
      text: "Result: Hi",
    });
  });

  it("names the default an empty icon uses, by whether the entity exists", () => {
    outputs = { "{{ e }}": "" };
    expect(preview({ icon: "{{ e }}", entity: "light.a" }).icon).toBe(
      "Empty: using the entity's icon",
    );
    expect(preview({ icon: "{{ e }}", entity: "light.gone" }).icon).toBe(
      "Empty: using the not-found icon (mdi:link-variant-off)",
    );
    expect(preview({ icon: "{{ e }}" }).icon).toBe(
      "Empty: using the default icon (mdi:information-outline)",
    );
  });

  it("names the default an empty name uses", () => {
    outputs = { "{{ e }}": "" };
    expect(preview({ name: "{{ e }}", entity: "light.a" }).name).toBe(
      "Empty: using the entity's name",
    );
    expect(preview({ name: "{{ e }}", entity: "light.gone" }).name).toBe(
      "Empty: using the entity ID (light.gone)",
    );
    expect(preview({ name: "{{ e }}" }).name).toBe('Empty: using "Status"');
  });

  it("says what an empty color and an empty text fall back to", () => {
    outputs = { "{{ e }}": "" };
    expect(preview({ color: "{{ e }}", text: "{{ e }}" })).toEqual({
      color: "Empty: using the default color",
      text: "Empty: the chip shows —",
    });
  });

  it("says the field was not rendered when the template fails or is unusable", () => {
    outputs = { "{{ bad }}": new Error("boom"), "{{ c }}": "not-a-color" };
    expect(
      preview({ icon: "{{ bad }}", text: "{{ bad }}", color: "{{ c }}" }),
    ).toEqual({
      icon: expect.stringMatching(/^Not rendered: using the default icon/),
      text: "Not rendered: the chip shows —",
      color: "Not rendered: using the default color",
    });
  });

  it("shows the resolved active value for every kind of rule", () => {
    outputs = {
      "{{ yes }}": "true",
      "{{ no }}": "false",
      "{{ typo }}": "",
      "{{ word }}": "maybe",
      "{{ bad }}": new Error("boom"),
    };
    const active = (value: unknown) => preview({ active: value }).active;
    expect(active("{{ yes }}")).toBe("Result: true");
    expect(active("{{ no }}")).toBe("Result: false");
    // A misspelled variable renders empty: the item is quietly inactive.
    expect(active("{{ typo }}")).toBe("Result: false");
    expect(active("{{ word }}")).toBe("Result: false");
    expect(active("{{ bad }}")).toBe("Result: false");
    expect(active("true")).toBe("Result: true");
    expect(active("false")).toBe("Result: false");
    expect(active(true)).toBe("Result: true");
    expect(active(7)).toBe("Result: false");
  });

  it("shows nothing for a blank active, which makes the item plain", () => {
    expect(preview({ active: "" })).toEqual({});
  });

  it("passes the item's entity to the template", () => {
    outputs = { "{{ entity }}": "light.a" };
    preview({ name: "{{ entity }}", entity: "light.a" });
    expect(renderTemplateValue).toHaveBeenCalledWith(hass, "{{ entity }}", {
      entity: "light.a",
    });
  });

  it("treats a malformed entity as omitted", () => {
    outputs = { "{{ e }}": "" };
    expect(preview({ icon: "{{ e }}", entity: "nope" }).icon).toMatch(
      /default icon/,
    );
  });
});

describe("automatic values of unset fields", () => {
  const defaults = (item: Record<string, unknown>, source: unknown = hass) =>
    templateFieldDefaults(
      parseTemplateItem({ type: "template", ...item }, 0),
      source,
    );

  it("names the entity's icon and name when the entity has a state", () => {
    expect(defaults({ entity: "light.a" })).toEqual({
      icon: "Automatic: the entity's icon",
      name: "Automatic: Kitchen Thing",
      color: "Neutral",
    });
  });

  it("names the not-found icon and the entity ID for a missing entity", () => {
    expect(defaults({ entity: "light.gone" })).toEqual({
      icon: "Automatic: mdi:link-variant-off (entity not found)",
      name: "Automatic: light.gone",
      color: "Neutral",
    });
  });

  it("names the information icon and Status without a usable entity", () => {
    for (const entity of [undefined, "not an id"])
      expect(defaults({ entity })).toEqual({
        icon: "Automatic: mdi:information-outline",
        name: "Automatic: Status",
        color: "Neutral",
      });
  });

  it("gives a rule item the primary color as its automatic color", () => {
    expect(defaults({ active: "{{ x }}" }).color).toBe(
      "Automatic: primary color",
    );
    expect(defaults({ active: false }).color).toBe("Automatic: primary color");
    expect(defaults({ active: "  " }).color).toBe("Neutral");
  });

  it("treats a blank literal as unset", () => {
    expect(defaults({ icon: "", name: "  ", color: "" })).toEqual({
      icon: "Automatic: mdi:information-outline",
      name: "Automatic: Status",
      color: "Neutral",
    });
  });

  it("says nothing for a configured or invalid field", () => {
    expect(
      defaults({
        entity: "light.a",
        icon: "{{ i }}",
        name: "Lamp",
        color: [1],
      }),
    ).toEqual({});
  });

  it("says nothing before states load or while the engine is missing", () => {
    expect(defaults({ entity: "light.a" }, null)).toEqual({});
    expect(defaults({}, {})).toEqual({});
    vi.stubGlobal("haNunjucks", undefined);
    expect(defaults({ entity: "light.a" })).toEqual({});
  });

  it("renders no template", () => {
    defaults({ entity: "light.a", active: "{{ x }}" });
    expect(renderTemplateValue).not.toHaveBeenCalled();
  });
});
