// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { AreaHubStatus } from "../../src/status/area-hub-status";
import {
  interpretTemplateResult,
  renderTemplateValue,
} from "../../src/shared/template-render";
import {
  makeHass,
  stateObject,
  type FixtureState,
} from "../shared/hass-fixture";

beforeAll(async () => {
  await import("../../src/status/area-hub-status");
});
afterEach(() => document.body.replaceChildren());

const type = "custom:area-hub-status";

async function mount(
  config: Record<string, unknown>,
  states: FixtureState[],
  context: unknown = { area_id: "kitchen" },
) {
  const element = document.createElement("area-hub-status") as AreaHubStatus;
  const hass = makeHass(states);
  document.body.append(element);
  element.setConfig({ type, ...config });
  element.hass = hass;
  element.context = context;
  await element.updateComplete;
  return { element, hass };
}

const row = (element: Element) =>
  element.shadowRoot!.querySelector<HTMLElement>(".row")!;
/** The item's label for assistive technology, whether passive or a button. */
const labelOf = (item: Element | undefined) =>
  item?.querySelector(".sr-only")?.textContent ??
  item?.querySelector("button")?.getAttribute("aria-label");
const items = (element: Element) => [
  ...element.shadowRoot!.querySelectorAll<HTMLElement>(".item"),
];

describe("target size", () => {
  it("marks interactive items so a small one reserves a 24px layout box", async () => {
    const { element } = await mount(
      {
        items: [
          { type: "entity", entity: "light.a" },
          { type: "entity", entity: "light.a", tap_action: { action: "none" } },
        ],
      },
      [stateObject("light.a", "on")],
    );
    expect(
      items(element).map((i) => i.classList.contains("interactive")),
    ).toEqual([true, false]);
  });
});

describe("rendering", () => {
  it("renders a named list of passive items with hidden label text and a title", async () => {
    const { element } = await mount(
      {
        items: [
          {
            type: "entity",
            entity: "light.a",
            name: "Lamp",
            tap_action: { action: "none" },
          },
        ],
      },
      [stateObject("light.a", "on")],
    );
    expect(row(element).getAttribute("role")).toBe("list");
    expect(row(element).getAttribute("aria-label")).toBe("Kitchen status");
    const [item] = items(element);
    expect(item?.getAttribute("role")).toBe("listitem");
    expect(item?.getAttribute("title")).toBe("Lamp, On");
    expect(item?.querySelector(".sr-only")?.textContent).toBe("Lamp, On");
    expect(item?.hasAttribute("aria-label")).toBe(false);
    expect(item?.hasAttribute("tabindex")).toBe(false);
    expect(item?.querySelector("button")).toBeNull();
    expect(
      item?.querySelector("ha-state-icon")?.getAttribute("aria-hidden"),
    ).toBe("true");
  });

  it("uses the Status name without an area context", async () => {
    const { element } = await mount(
      { items: [{ type: "entity", entity: "light.a" }] },
      [stateObject("light.a", "on")],
      {},
    );
    expect(row(element).getAttribute("aria-label")).toBe("Status");
  });

  it("drops the list role and name when nothing is rendered", async () => {
    for (const config of [{ items: [] }, { items: [{ type: "entity" }] }]) {
      const { element } = await mount(config, []);
      expect(row(element).hasAttribute("role")).toBe(false);
      expect(row(element).hasAttribute("aria-label")).toBe(false);
      expect(items(element)).toHaveLength(0);
      element.remove();
    }
  });

  it("renders nothing until hass.states exists", async () => {
    const element = document.createElement("area-hub-status") as AreaHubStatus;
    document.body.append(element);
    element.setConfig({ type, items: [{ type: "entity", entity: "light.a" }] });
    element.hass = undefined;
    await element.updateComplete;
    expect(items(element)).toHaveLength(0);
    element.hass = makeHass([stateObject("light.a", "on")]);
    await element.updateComplete;
    expect(items(element)).toHaveLength(1);
  });

  it("shows the marker, hides it from assistive technology, and keeps it out of the label", async () => {
    const { element } = await mount(
      {
        items: [
          { type: "entity", entity: "binary_sensor.leak" },
          { type: "entity", entity: "light.gone" },
          { type: "entity", entity: "binary_sensor.ok" },
        ],
      },
      [
        stateObject("binary_sensor.leak", "unavailable"),
        stateObject("binary_sensor.ok", "unknown"),
      ],
    );
    const [leak, gone, ok] = items(element);
    for (const item of [leak, gone]) {
      expect(item?.classList.contains("unavailable")).toBe(true);
      const marker = item?.querySelector(".marker");
      expect(marker?.textContent).toBe("?");
      expect(marker?.getAttribute("aria-hidden")).toBe("true");
      expect(labelOf(item)).not.toContain("?");
    }
    expect(gone?.querySelector("ha-icon")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(
      (gone?.querySelector("ha-icon") as unknown as { icon: string }).icon,
    ).toBe("mdi:link-variant-off");
    expect(ok?.querySelector(".marker")).toBeNull();
  });

  it("styles by appearance and passes color through the public variables", async () => {
    const { element } = await mount(
      {
        items: [
          { type: "entity", entity: "light.a", color: "red" },
          { type: "entity", entity: "light.b", color: "red" },
          { type: "entity", entity: "lock.a", color: "teal" },
          { type: "entity", entity: "lock.a" },
        ],
      },
      [
        stateObject("light.a", "on"),
        stateObject("light.b", "off"),
        stateObject("lock.a", "locked"),
      ],
    );
    const [active, inactive, accent, plain] = items(element);
    expect(active?.className).toContain("active");
    expect(
      active?.style.getPropertyValue("--area-hub-status-active-color"),
    ).toBe("var(--red-color)");
    expect(inactive?.className).toContain("inactive");
    expect(inactive?.getAttribute("style")).toBeNull();
    expect(accent?.className).toContain("plain");
    expect(
      accent?.style.getPropertyValue("--area-hub-status-plain-color"),
    ).toBe("var(--teal-color)");
    expect(plain?.getAttribute("style")).toBeNull();
  });

  it("keeps configured order and aligns the group by class", async () => {
    const { element } = await mount(
      {
        alignment: "end",
        items: [
          { type: "entity", entity: "light.b", name: "B" },
          { type: "entity", entity: "light.a", name: "A" },
        ],
      },
      [stateObject("light.a", "on"), stateObject("light.b", "off")],
    );
    expect(row(element).classList.contains("end")).toBe(true);
    expect(items(element).map((i) => i.getAttribute("title"))).toEqual([
      "B, Off",
      "A, On",
    ]);
  });

  it("sets the feature height from item_height and clears it again", async () => {
    const { element, hass } = await mount(
      { item_height: 48, items: [{ type: "entity", entity: "light.a" }] },
      [stateObject("light.a", "on")],
    );
    expect(element.style.getPropertyValue("--feature-height")).toBe("48px");
    element.setConfig({ type, items: [{ type: "entity", entity: "light.a" }] });
    element.hass = hass;
    await element.updateComplete;
    expect(element.style.getPropertyValue("--feature-height")).toBe("");
  });

  it("does not modify the configuration object it is given", async () => {
    const config = {
      type,
      items: [{ type: "entity", entity: "light.a", active_states: "on" }],
    };
    const snapshot = structuredClone(config);
    const element = document.createElement("area-hub-status") as AreaHubStatus;
    element.setConfig(config);
    expect(config).toEqual(snapshot);
  });

  it("throws for a malformed feature but not for a bad item", async () => {
    const element = document.createElement("area-hub-status") as AreaHubStatus;
    expect(() => element.setConfig({ type: "custom:x" })).toThrow();
    expect(() => element.setConfig({ type, items: {} })).toThrow();
    expect(() =>
      element.setConfig({ type, items: ["x", { type: "bad" }] }),
    ).not.toThrow();
  });
});

describe("updates over time", () => {
  const config = {
    items: [{ type: "entity", entity: "light.a", name: "Lamp" }],
  };

  it("redraws nothing when a hass update changes nothing the row shows", async () => {
    const light = stateObject("light.a", "on");
    const { element } = await mount(config, [
      light,
      stateObject("sensor.z", "1"),
    ]);
    const before = items(element)[0];
    const update = vi.spyOn(
      element as unknown as { render(): unknown },
      "render",
    );
    element.hass = makeHass([light, stateObject("sensor.z", "2")]);
    await element.updateComplete;
    expect(update).not.toHaveBeenCalled();
    expect(items(element)[0]).toBe(before);
  });

  it("updates the same DOM item when its state changes", async () => {
    const { element } = await mount(config, [stateObject("light.a", "on")]);
    const before = items(element)[0];
    element.hass = makeHass([stateObject("light.a", "off")]);
    await element.updateComplete;
    const after = items(element)[0];
    expect(after).toBe(before);
    expect(after?.className).toContain("inactive");
    expect(after?.getAttribute("title")).toBe("Lamp, Off");
  });

  it("follows an entity through unavailable, removal, and return", async () => {
    const { element } = await mount(config, [stateObject("light.a", "on")]);
    const step = async (states: FixtureState[]) => {
      element.hass = makeHass(states);
      await element.updateComplete;
      return items(element)[0]!;
    };
    expect(
      (await step([stateObject("light.a", "unavailable")])).className,
    ).toContain("unavailable");
    const gone = await step([]);
    expect(gone.getAttribute("title")).toBe("Lamp, Not found");
    expect(gone.querySelector(".marker")).not.toBeNull();
    const back = await step([stateObject("light.a", "on")]);
    expect(back.className).toContain("active");
    expect(back.querySelector(".marker")).toBeNull();
  });

  it("redraws when only an icon-relevant attribute changes", async () => {
    const { element } = await mount(config, [stateObject("light.a", "on")]);
    const icon = () =>
      element.shadowRoot!.querySelector("ha-state-icon") as unknown as {
        stateObj: FixtureState;
      };
    const first = icon().stateObj;
    element.hass = makeHass([
      stateObject("light.a", "on", { icon: "mdi:new" }),
    ]);
    await element.updateComplete;
    expect(icon().stateObj).not.toBe(first);
  });

  it("renames derived names on a context-free hass change", async () => {
    const { element, hass } = await mount(
      { items: [{ type: "entity", entity: "light.a" }] },
      [stateObject("light.a", "on")],
    );
    expect(items(element)[0]?.getAttribute("title")).toBe("Kitchen Thing, On");
    const renamed = makeHass(Object.values(hass.states) as FixtureState[]);
    renamed.formatEntityName.mockImplementation(() => "Den Thing");
    element.hass = renamed;
    await element.updateComplete;
    expect(items(element)[0]?.getAttribute("title")).toBe("Den Thing, On");
  });

  it("recomputes when the context or configuration changes", async () => {
    const { element, hass } = await mount(config, [
      stateObject("light.a", "on"),
    ]);
    hass.areas.other = { name: "Other" };
    element.hass = { ...hass };
    element.context = { area_id: "other" };
    await element.updateComplete;
    expect(row(element).getAttribute("aria-label")).toBe("Other status");
    element.setConfig({ type, alignment: "end", items: config.items });
    await element.updateComplete;
    expect(row(element).classList.contains("end")).toBe(true);
  });
});

describe("click isolation", () => {
  it("stops clicks on items and blank row space from reaching the parent", async () => {
    const parent = document.createElement("div");
    const listener = vi.fn();
    parent.addEventListener("click", listener);
    document.body.append(parent);
    const element = document.createElement("area-hub-status") as AreaHubStatus;
    parent.append(element);
    element.setConfig({
      type,
      items: [
        { type: "entity", entity: "light.a" },
        { type: "entity", entity: "light.a", tap_action: { action: "none" } },
      ],
    });
    element.hass = makeHass([stateObject("light.a", "on")]);
    await element.updateComplete;
    for (const target of [...items(element), row(element), element]) {
      target.dispatchEvent(
        new MouseEvent("click", { bubbles: true, composed: true }),
      );
    }
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("feature properties", () => {
  it("keeps an item that names its entity even when the host excludes it", async () => {
    const { element } = await mount(
      { items: [{ type: "entity", entity: "light.a" }] },
      [stateObject("light.a", "on")],
      { area_id: "kitchen", exclude_entities: ["light.a"] },
    );
    expect(items(element)).toHaveLength(1);
  });

  it("treats a non-record context or an empty area_id as no area", async () => {
    for (const context of [null, "kitchen", 3, { area_id: "" }]) {
      const { element } = await mount(
        { items: [{ type: "entity", entity: "light.a" }] },
        [stateObject("light.a", "on")],
        context,
      );
      expect(element.context).toEqual({});
      expect(row(element).getAttribute("aria-label")).toBe("Status");
      document.body.replaceChildren();
    }
  });

  it("does not throw for a state without attributes", async () => {
    const { element, hass } = await mount(
      { items: [{ type: "entity", entity: "light.a" }] },
      [],
    );
    (hass.states as Record<string, unknown>)["light.a"] = {
      entity_id: "light.a",
      state: "on",
    };
    expect(() => {
      element.hass = { ...hass };
    }).not.toThrow();
    await element.updateComplete;
    expect(items(element)[0]?.classList.contains("unavailable")).toBe(true);
  });
});

describe("chips", () => {
  const chip = (extra = {}) => ({
    type: "entity",
    entity: "sensor.a",
    name: "Temp",
    state_content: "state",
    ...extra,
  });

  it("renders the icon and visible text as decoration beside the hidden label", async () => {
    const { element } = await mount({ items: [chip()] }, [
      stateObject("sensor.a", "21.5"),
    ]);
    const [item] = items(element);
    expect(item?.classList.contains("chip")).toBe(true);
    expect(item?.classList.contains("indicator")).toBe(false);
    expect(item?.getAttribute("role")).toBe("listitem");
    expect(item?.getAttribute("title")).toBe("Temp, 21.5");
    const text = item?.querySelector(".chip-text");
    expect(text?.textContent).toBe("21.5");
    expect(text?.getAttribute("aria-hidden")).toBe("true");
    expect(labelOf(item)).toBe("Temp, 21.5");
  });

  it("shows a dash without a marker while unavailable, and keeps the full text in the title", async () => {
    const { element } = await mount({ items: [chip()] }, [
      stateObject("sensor.a", "unavailable"),
    ]);
    const [item] = items(element);
    expect(item?.querySelector(".chip-text")?.textContent).toBe("—");
    expect(item?.querySelector(".marker")).toBeNull();
    expect(item?.getAttribute("title")).toBe("Temp, Unavailable");
    expect(labelOf(item)).not.toContain("—");
  });

  it("updates the text on a state change and stays a chip", async () => {
    const { element, hass } = await mount({ items: [chip()] }, [
      stateObject("sensor.a", "1"),
    ]);
    element.hass = makeHass([stateObject("sensor.a", "2")]);
    await element.updateComplete;
    expect(items(element)[0]?.querySelector(".chip-text")?.textContent).toBe(
      "2",
    );
    element.hass = { ...hass, states: {} };
    await element.updateComplete;
    expect(items(element)[0]?.classList.contains("chip")).toBe(true);
    expect(items(element)[0]?.querySelector(".chip-text")?.textContent).toBe(
      "—",
    );
  });

  it("mixes chips and indicators in configured order", async () => {
    const { element } = await mount(
      {
        items: [
          { type: "entity", entity: "light.a", name: "Lamp" },
          chip(),
          { type: "entity", entity: "light.a", name: "Lamp 2" },
        ],
      },
      [stateObject("light.a", "on"), stateObject("sensor.a", "3")],
    );
    expect(items(element).map((i) => i.classList.contains("chip"))).toEqual([
      false,
      true,
      false,
    ]);
  });
});

describe("template items", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("renders a chip and follows its template across updates, and drops it with the engine", async () => {
    vi.stubGlobal("haNunjucks", { env: {} });
    let count = "2";
    vi.mocked(renderTemplateValue).mockImplementation((_hass, template) =>
      interpretTemplateResult(template.includes("active") ? "true" : count),
    );
    const { element, hass } = await mount(
      {
        items: [
          {
            type: "template",
            name: "Open windows",
            text: "{{ count }}",
            active: "{{ active }}",
          },
        ],
      },
      [],
    );
    const [item] = items(element);
    expect(item?.classList.contains("chip")).toBe(true);
    expect(item?.classList.contains("active")).toBe(true);
    expect(item?.querySelector(".chip-text")?.textContent).toBe("2");
    expect(item?.querySelector(".marker")).toBeNull();
    expect(labelOf(item)).toBe("Open windows, 2, Active");

    count = "3";
    element.hass = { ...hass };
    await element.updateComplete;
    expect(items(element)[0]).toBe(item);
    expect(item?.querySelector(".chip-text")?.textContent).toBe("3");

    vi.stubGlobal("haNunjucks", undefined);
    element.hass = { ...hass };
    await element.updateComplete;
    expect(items(element)).toHaveLength(0);
    expect(element.shadowRoot!.textContent).not.toContain("{{");
  });
});

describe("static styles", () => {
  const css = () =>
    (
      customElements.get("area-hub-status") as unknown as {
        styles: { cssText: string };
      }
    ).styles.cssText;

  it("lays items out in one grid row so indicators stay round as it grows", () => {
    // Layout needs a browser; this pins the rules the harness checks there.
    expect(css()).toMatch(/\.row\s*{[^}]*display:\s*grid/);
    expect(css()).toMatch(/\.row\s*{[^}]*grid-auto-flow:\s*column/);
    expect(css()).toMatch(/\.row\s*{[^}]*align-items:\s*stretch/);
    expect(css()).toMatch(/\.indicator\s*{[^}]*aspect-ratio:\s*1/);
  });

  it("aligns End with an auto margin in an auto first column", () => {
    expect(css()).toMatch(
      /\.row\.end\s*{[^}]*grid-template-columns:\s*minmax\(max-content,\s*auto\)/,
    );
    expect(css()).toMatch(
      /\.row\.end > \.item:first-child\s*{[^}]*margin-inline-start:\s*auto/,
    );
  });

  it("scrolls overflow with a thin scrollbar", () => {
    expect(css()).toMatch(/overflow-x:\s*auto/);
    expect(css()).toMatch(/scrollbar-width:\s*thin/);
  });

  it("draws a two-tone focus ring on the button, inside the item", () => {
    expect(css()).toMatch(/\.target:focus-visible\s*{[^}]*outline-offset:\s*-/);
    expect(css()).toMatch(/\.target:focus-visible\s*{[^}]*box-shadow:\s*inset/);
  });

  it("caps chip width and truncates only the text", () => {
    expect(css()).toMatch(
      /\.chip\s*{[^}]*max-width:\s*var\(--area-hub-status-chip-max-width,\s*160px\)/,
    );
    expect(css()).toMatch(/\.chip-text\s*{[^}]*text-overflow:\s*ellipsis/);
    expect(css()).toMatch(/ha-state-icon\s*{[^}]*flex:\s*none/);
  });

  it("draws the unavailable dash in the neutral icon color", () => {
    expect(css()).toMatch(
      /\.item\.unavailable \.chip-text\s*{[^}]*color:\s*inherit/,
    );
  });

  it("hides empty chip text so no gap remains", () => {
    expect(css()).toMatch(/\.chip-text:empty\s*{[^}]*display:\s*none/);
  });

  it("adjusts borders for forced colors", () => {
    expect(css()).toMatch(/@media \(forced-colors: active\)[\s\S]*Highlight/);
  });
});

describe("tap actions", () => {
  const buttons = (element: Element) => [
    ...element.shadowRoot!.querySelectorAll<HTMLButtonElement>("button"),
  ];

  it("renders an interactive item as a labelled native button in its list item", async () => {
    const { element } = await mount(
      { items: [{ type: "entity", entity: "light.a", name: "Lamp" }] },
      [stateObject("light.a", "on")],
    );
    const [item] = items(element);
    const [button] = buttons(element);
    expect(item?.getAttribute("role")).toBe("listitem");
    expect(button?.parentElement).toBe(item);
    expect(button?.type).toBe("button");
    expect(button?.getAttribute("aria-label")).toBe("Lamp, On");
    expect(item?.getAttribute("title")).toBe("Lamp, On");
    // The button carries the label, so no hidden duplicate is read.
    expect(item?.querySelector(".sr-only")).toBeNull();
  });

  it("renders passive items with hidden text and no button or tab stop", async () => {
    const { element } = await mount(
      {
        items: [
          { type: "entity", entity: "light.a", tap_action: { action: "none" } },
          { type: "entity", entity: "light.gone" },
          {
            type: "entity",
            entity: "light.a",
            tap_action: { action: "toggle" },
          },
        ],
      },
      [stateObject("light.a", "on")],
    );
    expect(buttons(element)).toHaveLength(0);
    for (const item of items(element)) {
      expect(item.querySelector(".sr-only")).not.toBeNull();
      expect(item.hasAttribute("tabindex")).toBe(false);
    }
  });

  it("fires hass-action with the default More-info for the item's entity", async () => {
    const { element } = await mount(
      { items: [{ type: "entity", entity: "light.a" }] },
      [stateObject("light.a", "on")],
    );
    const listener = vi.fn();
    element.addEventListener("hass-action", listener);
    buttons(element)[0]!.click();
    expect(listener).toHaveBeenCalledTimes(1);
    const event = listener.mock.calls[0]![0] as CustomEvent;
    expect(event.bubbles).toBe(true);
    expect(event.composed).toBe(true);
    expect(event.detail).toEqual({
      config: { entity: "light.a", tap_action: { action: "more-info" } },
      action: "tap",
    });
  });

  it("passes an explicit action through untouched, including confirmation", async () => {
    const tap_action = {
      action: "url",
      url_path: "https://example.com",
      confirmation: { text: "Go?" },
    };
    const { element } = await mount(
      { items: [{ type: "entity", entity: "light.a", tap_action }] },
      [stateObject("light.a", "on")],
    );
    const listener = vi.fn();
    element.addEventListener("hass-action", listener);
    buttons(element)[0]!.click();
    expect(
      (listener.mock.calls[0]![0] as CustomEvent).detail.config.tap_action,
    ).toEqual(tap_action);
  });

  it("targets tap_action.entity and becomes interactive when it appears", async () => {
    const tap_action = { action: "more-info", entity: "sensor.x" };
    const { element, hass } = await mount(
      { items: [{ type: "entity", entity: "light.a", tap_action }] },
      [stateObject("light.a", "on")],
    );
    expect(buttons(element)).toHaveLength(0);
    element.hass = makeHass([
      stateObject("light.a", "on"),
      stateObject("sensor.x", "1"),
    ]);
    await element.updateComplete;
    expect(buttons(element)).toHaveLength(1);
    const listener = vi.fn();
    element.addEventListener("hass-action", listener);
    buttons(element)[0]!.click();
    expect((listener.mock.calls[0]![0] as CustomEvent).detail.config).toEqual({
      entity: "light.a",
      tap_action,
    });
    element.hass = hass;
    await element.updateComplete;
    expect(buttons(element)).toHaveLength(0);
  });

  it("does not redraw when an update leaves the action unchanged", async () => {
    const { element, hass } = await mount(
      { items: [{ type: "entity", entity: "light.a" }] },
      [stateObject("light.a", "on")],
    );
    const button = buttons(element)[0];
    element.hass = { ...hass };
    await element.updateComplete;
    expect(buttons(element)[0]).toBe(button);
  });

  it("stops clicks on buttons, passive items, and blank space at the feature", async () => {
    const parent = document.createElement("div");
    const listener = vi.fn();
    parent.addEventListener("click", listener);
    document.body.append(parent);
    const element = document.createElement("area-hub-status") as AreaHubStatus;
    parent.append(element);
    element.setConfig({
      type,
      items: [
        { type: "entity", entity: "light.a" },
        { type: "entity", entity: "light.a", tap_action: { action: "none" } },
      ],
    });
    element.hass = makeHass([stateObject("light.a", "on")]);
    await element.updateComplete;
    buttons(element)[0]!.click();
    for (const target of [...items(element), row(element)]) target.click();
    expect(listener).not.toHaveBeenCalled();
  });
});
