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
import type { AreaHubStatusEditor } from "../../../src/status/editor/area-hub-status-editor";
import { ensureCardForm } from "../../../src/shared/ha-elements";
import { renderTemplateValue } from "../../../src/shared/template-render";
import { makeHass, stateObject } from "../../shared/hass-fixture";

vi.mock(import("../../../src/shared/ha-elements"), async (importOriginal) => ({
  ...(await importOriginal()),
  ensureCardForm: vi.fn(async () => {}),
}));

beforeAll(async () => {
  await import("../../../src/status/editor/area-hub-status-editor");
});
beforeEach(() => {
  vi.mocked(ensureCardForm).mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("CSS", { supports: () => true });
  vi.mocked(renderTemplateValue).mockReset();
  vi.mocked(renderTemplateValue).mockImplementation(
    (_hass, template) => template,
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

const type = "custom:area-hub-status";
const hass = makeHass([
  stateObject("light.a", "on", { entity_name: "Lamp" }),
  stateObject("light.b", "off", { entity_name: "Porch" }),
  stateObject("sensor.t", "21.5", { entity_name: "Temperature" }),
]);

type Form = HTMLElement & {
  data: Record<string, unknown>;
  schema: { name: string; selector: Record<string, unknown> }[];
  disabled: boolean;
  computeLabel: () => string;
  computeHelper: () => string | undefined;
};

async function mount(config: unknown, withHass = true) {
  const editor = document.createElement(
    "area-hub-status-editor",
  ) as AreaHubStatusEditor;
  const emitted: Record<string, unknown>[] = [];
  editor.addEventListener("config-changed", (event) =>
    emitted.push((event as CustomEvent).detail.config),
  );
  if (withHass) editor.hass = hass;
  editor.setConfig(config);
  document.body.append(editor);
  await settle(editor);
  return { editor, emitted };
}

async function settle(editor: AreaHubStatusEditor) {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await editor.updateComplete;
}

const root = (editor: Element) => editor.shadowRoot!;
const text = (editor: Element) =>
  root(editor).textContent!.replace(/\s+/g, " ");
const rows = (editor: Element) => [
  ...root(editor).querySelectorAll<HTMLElement>(".item-row"),
];
const back = (editor: Element) =>
  root(editor).querySelector(".back")?.textContent?.trim();
const button = (editor: Element, label: string) =>
  root(editor).querySelector<HTMLButtonElement>(
    `button[aria-label="${label}"]`,
  )!;
const field = (editor: Element, name: string) =>
  [...root(editor).querySelectorAll<Form>("ha-form")].find(
    (form) => form.schema[0]?.name === name,
  );

function change(editor: Element, name: string, value: unknown) {
  const form = field(editor, name);
  if (!form) throw new Error(`No ${name} control`);
  form.dispatchEvent(
    new CustomEvent("value-changed", {
      detail: { value: { ...form.data, [name]: value } },
      bubbles: true,
      composed: true,
    }),
  );
}

const feature = (items: unknown[], extra: Record<string, unknown> = {}) => ({
  type,
  ...extra,
  items,
});

describe("loading", () => {
  it("shows a loading message until the form component is defined", async () => {
    let resolve!: () => void;
    vi.mocked(ensureCardForm).mockReturnValueOnce(
      new Promise<void>((done) => (resolve = done)),
    );
    const { editor } = await mount(feature([]));
    expect(text(editor)).toContain("Loading editor…");
    expect(root(editor).querySelector("ha-form")).toBeNull();
    resolve();
    await settle(editor);
    expect(text(editor)).not.toContain("Loading editor…");
    expect(root(editor).querySelector("ha-form")).not.toBeNull();
  });

  it("shows the error when the form component cannot load", async () => {
    vi.mocked(ensureCardForm).mockRejectedValueOnce(new Error("no form"));
    const { editor } = await mount(feature([]));
    expect(text(editor)).toContain("no form");
    expect(root(editor).querySelector("ha-form")).toBeNull();
  });

  it("ignores a load that finishes after the editor is removed", async () => {
    let resolve!: () => void;
    vi.mocked(ensureCardForm).mockReturnValueOnce(
      new Promise<void>((done) => (resolve = done)),
    );
    const { editor } = await mount(feature([]));
    editor.remove();
    resolve();
    await new Promise((done) => setTimeout(done, 0));
    expect(root(editor).querySelector("ha-form")).toBeNull();
  });
});

describe("list view", () => {
  it("prompts for a first item and offers both add buttons", async () => {
    const { editor } = await mount(feature([]));
    expect(text(editor)).toContain("Add an item to get started");
    expect(root(editor).querySelector("ul")).toBeNull();
    expect(text(editor)).toContain("Add entity item");
    expect(text(editor)).toContain("Add template item");
  });

  it("shows alignment and item height with their saved values and the helper text", async () => {
    const { editor } = await mount(
      feature([], { alignment: "end", item_height: 40 }),
    );
    expect(field(editor, "alignment")?.data.alignment).toBe("end");
    expect(field(editor, "item_height")?.data.item_height).toBe(40);
    expect(field(editor, "item_height")?.computeHelper()).toBe(
      "Visible indicator and chip height.",
    );
    expect(field(editor, "item_height")?.computeLabel()).toBe(
      "Item height (default 32 px)",
    );
  });

  it("shows each warning under the control it describes", async () => {
    const { editor } = await mount(
      feature([], { alignment: "middle", item_height: -2 }),
    );
    const alignment = field(editor, "alignment")!.parentElement!;
    const height = field(editor, "item_height")!.parentElement!;
    expect(alignment.textContent).toContain("must be start or end");
    expect(height.textContent).toContain("positive number");
    expect(root(editor).querySelector("[role=alert]")).toBeNull();
  });

  it("writes alignment and item height only when changed, and clears the height", async () => {
    const { editor, emitted } = await mount(feature([]));
    change(editor, "alignment", "start");
    expect(emitted).toHaveLength(0);
    change(editor, "alignment", "end");
    expect(emitted.at(-1)).toEqual(feature([], { alignment: "end" }));
    change(editor, "item_height", 44);
    expect(emitted.at(-1)).toEqual(
      feature([], { alignment: "end", item_height: 44 }),
    );
    await settle(editor);
    change(editor, "item_height", undefined);
    expect(emitted.at(-1)).toEqual(feature([], { alignment: "end" }));
  });

  it("lists each item with its name, summary, and live icon", async () => {
    const { editor } = await mount(
      feature([
        { type: "entity", entity: "light.a" },
        { type: "entity", entity: "sensor.t", state_content: "state" },
      ]),
    );
    const [first, second] = rows(editor);
    expect(first?.textContent).toContain("Kitchen Lamp");
    expect(first?.textContent).toContain("Entity · indicator");
    expect(second?.textContent).toContain("Entity · chip");
    const preview = first!.querySelector(".preview")!;
    expect(preview.classList.contains("active")).toBe(true);
    expect(preview.querySelector("ha-state-icon")).not.toBeNull();
  });

  it("draws a missing entity as unavailable with the not-found icon", async () => {
    const { editor } = await mount(
      feature([{ type: "entity", entity: "light.gone" }]),
    );
    const preview = rows(editor)[0]!.querySelector(".preview")!;
    expect(preview.classList.contains("unavailable")).toBe(true);
    expect(preview.querySelector(".marker")?.textContent).toBe("?");
    expect(preview.querySelector("ha-icon")).not.toBeNull();
  });

  it("marks an item with a diagnostic as not shown, and one with warnings by count", async () => {
    const { editor } = await mount(
      feature([
        { type: "entity" },
        {
          type: "entity",
          entity: "light.a",
          icon: "{{ x }}",
          tap_action: { action: "toggle" },
        },
        { type: "entity", entity: "light.b", icon: "{{ x }}" },
        { type: "entity", entity: "light.b" },
      ]),
    );
    const [stub, two, one, clean] = rows(editor);
    expect(stub?.textContent).toContain("Entity item");
    expect(stub?.textContent).toContain("Not shown: entity: is required");
    expect(stub?.querySelector(".error-icon")).not.toBeNull();
    expect(stub?.querySelector(".badge")).toBeNull();
    expect(two?.querySelector(".badge")?.textContent?.trim()).toBe(
      "2 warnings",
    );
    expect(one?.querySelector(".badge")?.textContent?.trim()).toBe("1 warning");
    expect(clean?.querySelector(".badge")).toBeNull();
    expect(clean?.querySelector(".error-icon")).toBeNull();
  });

  it("calls a template item with neither entity nor name 'Template item'", async () => {
    const { editor } = await mount(feature([{ type: "template" }]));
    expect(rows(editor)[0]?.textContent).toContain("Template item");
  });

  it("labels every button with its item and dims the end buttons", async () => {
    const { editor } = await mount(
      feature([
        { type: "entity", entity: "light.a" },
        { type: "entity", entity: "light.b" },
      ]),
    );
    for (const label of [
      "Move Kitchen Lamp up",
      "Move Kitchen Lamp down",
      "Edit Kitchen Lamp",
      "Delete Kitchen Lamp",
      "Move Kitchen Porch down",
    ])
      expect(button(editor, label)).not.toBeNull();
    const up = button(editor, "Move Kitchen Lamp up");
    expect(up.getAttribute("aria-disabled")).toBe("true");
    expect(up.disabled).toBe(false);
    expect(
      button(editor, "Move Kitchen Lamp down").getAttribute("aria-disabled"),
    ).toBe("false");
    expect(
      button(editor, "Move Kitchen Porch down").getAttribute("aria-disabled"),
    ).toBe("true");
    expect(
      root(editor).querySelectorAll("mwc-icon-button, ha-icon-button"),
    ).toHaveLength(0);
  });

  it("reorders with the move buttons and ignores the dimmed ones", async () => {
    const items = [
      { type: "entity", entity: "light.a" },
      { type: "entity", entity: "light.b" },
    ];
    const { editor, emitted } = await mount(feature(items, { keep: 1 }));
    button(editor, "Move Kitchen Lamp up").click();
    button(editor, "Move Kitchen Porch down").click();
    expect(emitted).toHaveLength(0);
    button(editor, "Move Kitchen Lamp down").click();
    expect(emitted.at(-1)).toEqual(feature([items[1], items[0]], { keep: 1 }));
    await settle(editor);
    expect(rows(editor)[0]?.textContent).toContain("Kitchen Porch");
  });

  it("deletes at once, without a confirmation", async () => {
    const items = [
      { type: "entity", entity: "light.a" },
      { type: "entity", entity: "light.b" },
    ];
    const { editor, emitted } = await mount(feature(items));
    button(editor, "Delete Kitchen Lamp").click();
    expect(emitted.at(-1)).toEqual(feature([items[1]]));
    expect(document.querySelector("dialog, ha-dialog")).toBeNull();
  });

  it("opens the item from its row or its edit button", async () => {
    const { editor } = await mount(
      feature([
        { type: "entity", entity: "light.a" },
        { type: "entity", entity: "light.b" },
      ]),
    );
    rows(editor)[1]!.click();
    await editor.updateComplete;
    expect(root(editor).querySelector(".back")?.textContent).toContain(
      "Kitchen Porch",
    );
    root(editor).querySelector<HTMLButtonElement>(".back")!.click();
    await editor.updateComplete;
    button(editor, "Edit Kitchen Lamp").click();
    await editor.updateComplete;
    expect(root(editor).querySelector(".back")?.textContent).toContain(
      "Kitchen Lamp",
    );
  });

  it("does not open the item when a row button is used", async () => {
    const { editor } = await mount(
      feature([
        { type: "entity", entity: "light.a" },
        { type: "entity", entity: "light.b" },
      ]),
    );
    button(editor, "Move Kitchen Lamp down").click();
    await editor.updateComplete;
    expect(root(editor).querySelector(".back")).toBeNull();
  });

  describe("YAML settings block", () => {
    it("is absent without warnings for fields that have no control", async () => {
      const { editor } = await mount(
        feature([], { alignment: "middle", item_height: 0 }),
      );
      expect(root(editor).querySelector(".yaml")).toBeNull();
    });

    it("shows an invalid feature style_vars, path-prefixed", async () => {
      const { editor } = await mount(feature([], { style_vars: "oops" }));
      const yaml = root(editor).querySelector(".yaml")!;
      expect(yaml.textContent).toContain("YAML settings");
      expect(yaml.textContent).toContain("style_vars: must be a map");
      expect(yaml.querySelector("[role=alert]")).toBeNull();
    });
  });
});

describe("adding items", () => {
  it("saves an entity stub and opens it with the diagnostic first", async () => {
    const { editor, emitted } = await mount(feature([], { alignment: "end" }));
    [...root(editor).querySelectorAll<HTMLButtonElement>("button")]
      .find((b) => b.textContent!.includes("Add entity item"))!
      .click();
    await editor.updateComplete;
    expect(emitted.at(-1)).toEqual(
      feature([{ type: "entity" }], { alignment: "end" }),
    );
    expect(back(editor)).toBe("Entity item");
    const diagnostic = root(editor).querySelector(".diagnostic")!;
    expect(diagnostic.textContent).toContain("items[0].entity: is required");
    // The diagnostic precedes every field, and follows the Type selector.
    const children = [...root(editor).querySelector(".stack")!.children];
    const typeIndex = children.indexOf(field(editor, "type")!);
    const diagnosticIndex = children.indexOf(diagnostic);
    const entityIndex = children.indexOf(
      field(editor, "entity")!.parentElement!,
    );
    expect(typeIndex).toBeLessThan(diagnosticIndex);
    expect(diagnosticIndex).toBeLessThan(entityIndex);
  });

  it("saves a template stub and opens it", async () => {
    const { editor, emitted } = await mount(feature([]));
    [...root(editor).querySelectorAll<HTMLButtonElement>("button")]
      .find((b) => b.textContent!.includes("Add template item"))!
      .click();
    await editor.updateComplete;
    expect(emitted.at(-1)).toEqual(feature([{ type: "template" }]));
    expect(back(editor)).toBe("Template item");
  });

  it("keeps a stub in the saved list when the user goes back without choosing", async () => {
    const { editor, emitted } = await mount(feature([]));
    [...root(editor).querySelectorAll<HTMLButtonElement>("button")]
      .find((b) => b.textContent!.includes("Add entity item"))!
      .click();
    await editor.updateComplete;
    root(editor).querySelector<HTMLButtonElement>(".back")!.click();
    await editor.updateComplete;
    expect(emitted).toHaveLength(1);
    expect(rows(editor)[0]?.textContent).toContain("Not shown");
  });
});

describe("entity item view", () => {
  const open = async (item: Record<string, unknown>, extra = {}) => {
    const mounted = await mount(feature([item], extra));
    button(mounted.editor, "Edit Kitchen Lamp").click();
    await mounted.editor.updateComplete;
    return mounted;
  };

  it("lists a saved active state the entity does not report as an option", async () => {
    const { editor } = await open({
      type: "entity",
      entity: "light.a",
      active_states: ["flickering", 3],
    });
    const selector = field(editor, "active_states")?.schema[0]?.selector as {
      select: { options: { value: string }[] };
    };
    const values = selector.select.options.map((option) => option.value);
    expect(values).toEqual(expect.arrayContaining(["on", "off"]));
    // A number in YAML is read as its text, so it shows as a chip too.
    expect(values).toContain("flickering");
    expect(values).toContain("3");
  });

  it("offers the entity item's controls with the right labels", async () => {
    const { editor } = await open({ type: "entity", entity: "light.a" });
    expect(field(editor, "type")?.disabled).toBe(false);
    expect(field(editor, "type")?.data.type).toBe("entity");
    const label = (name: string) => field(editor, name)?.computeLabel();
    expect(label("entity")).toBe("Entity");
    expect(label("state_content")).toBe("Show state as text");
    expect(label("active_states")).toBe("Active states");
    expect(label("icon")).toBe("Icon");
    expect(label("name")).toBe("Name");
    expect(label("color")).toBe("Active color");
    expect(label("hide_when_inactive")).toBe("Hide when inactive");
    expect(label("tap_action")).toBe("Tap action");
    expect(field(editor, "entity")?.schema[0]).not.toHaveProperty("required");
    expect(field(editor, "active_states")?.schema[0]?.selector).toMatchObject({
      select: { multiple: true, custom_value: true },
    });
    expect(field(editor, "name")?.schema[0]).toMatchObject({
      selector: { entity_name: {} },
      context: { entity: "entity" },
    });
    expect(field(editor, "tap_action")?.schema[0]?.selector).toMatchObject({
      ui_action: { default_action: "more-info" },
    });
    expect(field(editor, "color")?.schema[0]?.selector).toEqual({
      ui_color: {
        include_state: false,
        include_none: false,
        default_color: "primary",
      },
    });
  });

  it("shows the automatic values as placeholders and saves none of them", async () => {
    const { editor, emitted } = await open({
      type: "entity",
      entity: "light.a",
    });
    expect(field(editor, "icon")?.schema[0]?.selector).toEqual({
      icon: { placeholder: "Automatic" },
    });
    expect(field(editor, "name")?.computeHelper()).toBe(
      "Automatic: Kitchen Lamp",
    );
    expect(field(editor, "active_states")?.computeHelper()).toBe(
      "on (default for on/off entities)",
    );
    expect(field(editor, "icon")?.data.icon).toBeUndefined();
    expect(field(editor, "name")?.data.name).toBeUndefined();
    expect(field(editor, "active_states")?.data.active_states).toBeUndefined();
    expect(field(editor, "tap_action")?.data.tap_action).toBeUndefined();
    change(editor, "icon", undefined);
    change(editor, "tap_action", undefined);
    expect(emitted).toHaveLength(0);
  });

  it.each([
    [{ type: "entity", entity: "sensor.t" }, "None (no active styling)"],
    [
      { type: "entity", entity: "light.a", active_states: [] },
      "None: plain item (set in YAML)",
    ],
  ])("shows the matching Active states placeholder", async (item, expected) => {
    const mounted = await mount(feature([item]));
    rows(mounted.editor)[0]!.click();
    await mounted.editor.updateComplete;
    expect(field(mounted.editor, "active_states")?.computeHelper()).toBe(
      expected,
    );
  });

  it("shows Hide when inactive only for rule items", async () => {
    const rule = await open({ type: "entity", entity: "light.a" });
    expect(field(rule.editor, "hide_when_inactive")).toBeDefined();
    document.body.replaceChildren();
    const plain = await mount(
      feature([{ type: "entity", entity: "sensor.t" }]),
    );
    rows(plain.editor)[0]!.click();
    await plain.editor.updateComplete;
    expect(field(plain.editor, "hide_when_inactive")).toBeUndefined();
    expect(field(plain.editor, "color")?.computeLabel()).toBe("Icon color");
    expect(field(plain.editor, "color")?.schema[0]?.selector).toEqual({
      ui_color: { include_state: false, include_none: false },
    });
  });

  it("writes a change into the item and keeps everything else", async () => {
    const item = {
      type: "entity",
      entity: "light.a",
      icon: "",
      text: "{{ 1 }}",
      extra: { keep: true },
      visibility: [{ condition: "state", state: "on" }],
    };
    const { editor, emitted } = await open(item);
    change(editor, "color", "red");
    expect(emitted.at(-1)).toEqual(feature([{ ...item, color: "red" }]));
    expect((emitted.at(-1)!.items as Record<string, unknown>[])[0]!.icon).toBe(
      "",
    );
  });

  it("clears a control by removing its key", async () => {
    const { editor, emitted } = await open({
      type: "entity",
      entity: "light.a",
      icon: "mdi:lamp",
      color: "red",
    });
    change(editor, "icon", "");
    await settle(editor);
    change(editor, "color", undefined);
    expect(emitted.at(-1)).toEqual(
      feature([{ type: "entity", entity: "light.a" }]),
    );
  });

  it("writes More info only when it is picked explicitly", async () => {
    const { editor, emitted } = await open({
      type: "entity",
      entity: "light.a",
    });
    change(editor, "tap_action", { action: "more-info" });
    expect(emitted.at(-1)).toEqual(
      feature([
        {
          type: "entity",
          entity: "light.a",
          tap_action: { action: "more-info" },
        },
      ]),
    );
  });

  it("toggles state_content and active states", async () => {
    const { editor, emitted } = await open({
      type: "entity",
      entity: "light.a",
    });
    change(editor, "state_content", true);
    await settle(editor);
    change(editor, "active_states", ["on", "unknown"]);
    expect(emitted.at(-1)).toEqual(
      feature([
        {
          type: "entity",
          entity: "light.a",
          state_content: "state",
          active_states: ["on", "unknown"],
        },
      ]),
    );
  });

  it("returns an item with a cleared entity to the stub's diagnostic", async () => {
    const { editor, emitted } = await open({
      type: "entity",
      entity: "light.a",
      icon: "mdi:lamp",
    });
    change(editor, "entity", undefined);
    expect(emitted.at(-1)).toEqual(
      feature([{ type: "entity", icon: "mdi:lamp" }]),
    );
    await settle(editor);
    expect(root(editor).querySelector(".diagnostic")?.textContent).toContain(
      "entity: is required",
    );
  });

  it("shows a field warning beneath its control, and the entity warning under Entity", async () => {
    const { editor } = await open({
      type: "entity",
      entity: "light.a",
      icon: "{{ x }}",
    });
    const icon = field(editor, "icon")!.parentElement!;
    expect(icon.textContent).toContain("Templates work only on template items");
    expect(icon.querySelector("[role=alert]")).toBeNull();
    document.body.replaceChildren();
    const gone = await mount(
      feature([{ type: "entity", entity: "light.gone" }]),
    );
    rows(gone.editor)[0]!.click();
    await gone.editor.updateComplete;
    expect(field(gone.editor, "entity")!.parentElement!.textContent).toContain(
      "Entity not found",
    );
  });

  it("shows the visibility summary and warnings for fields without a control", async () => {
    const { editor } = await open({
      type: "entity",
      entity: "light.a",
      visibility: [
        { condition: "state", state: "on" },
        { condition: "screen", media_query: "x" },
      ],
      style_vars: { "--area-hub-status-gap": "4px" },
    });
    const yaml = root(editor).querySelector(".yaml")!;
    expect(yaml.textContent).toContain("Shown only when 2 conditions are met");
    expect(yaml.textContent).toContain("items[0].visibility[1]");
    expect(yaml.textContent).toContain("items[0].style_vars");
    expect(yaml.textContent).toContain("YAML");
  });

  it("says when there are no visibility conditions", async () => {
    const { editor } = await open({ type: "entity", entity: "light.a" });
    expect(root(editor).querySelector(".yaml")?.textContent).toContain(
      "No visibility conditions",
    );
  });

  it("moves a Hide when inactive warning to the YAML settings on a plain item", async () => {
    const mounted = await mount(
      feature([
        { type: "entity", entity: "sensor.t", hide_when_inactive: true },
      ]),
    );
    rows(mounted.editor)[0]!.click();
    await mounted.editor.updateComplete;
    expect(root(mounted.editor).querySelector(".yaml")?.textContent).toContain(
      "items[0].hide_when_inactive",
    );
  });
});

describe("template item view", () => {
  const template = {
    type: "template",
    entity: "light.a",
    text: "{{ 1 }}",
    active: "{{ 2 }}",
    icon: "",
    visibility: [{ condition: "state", state: "on" }],
    mystery: [1],
  };
  const open = async (item: Record<string, unknown> = template) => {
    vi.stubGlobal("haNunjucks", { env: {} });
    const mounted = await mount(feature([item]));
    rows(mounted.editor)[0]!.click();
    await mounted.editor.updateComplete;
    return mounted;
  };
  const previews = (editor: Element) =>
    Object.fromEntries(
      [...root(editor).querySelectorAll<HTMLElement>(".template-preview")].map(
        (element) => [element.dataset.field, element.textContent?.trim()],
      ),
    );

  it("offers the template item's controls in order, with the template selector", async () => {
    const { editor } = await open();
    const names = [...root(editor).querySelectorAll<Form>("ha-form")].map(
      (form) => form.schema[0]!.name,
    );
    expect(names).toEqual([
      "type",
      "entity",
      "text",
      "active",
      "icon",
      "name",
      "color",
      "hide_when_inactive",
      "tap_action",
    ]);
    for (const name of ["text", "active", "icon", "name", "color"])
      expect(field(editor, name)?.schema[0]?.selector).toEqual({
        template: { preview: false },
      });
    expect(field(editor, "entity")?.schema[0]).toMatchObject({
      selector: { entity: {} },
    });
    expect(field(editor, "entity")?.schema[0]).not.toHaveProperty("required");
    const label = (name: string) => field(editor, name)?.computeLabel();
    expect(label("text")).toBe("Text");
    expect(label("active")).toBe("Active");
    expect(label("icon")).toBe("Icon");
    expect(label("name")).toBe("Name");
    expect(label("color")).toBe("Active color");
    expect(field(editor, "tap_action")?.schema[0]?.selector).toMatchObject({
      ui_action: { default_action: "more-info" },
    });
    expect(field(editor, "tap_action")?.computeHelper()).toBe(
      "Default: More info",
    );
  });

  it("labels the color by rule, and defaults the tap action to none without an entity", async () => {
    const { editor } = await open({ type: "template", text: "{{ 1 }}" });
    expect(field(editor, "color")?.computeLabel()).toBe("Icon color");
    expect(field(editor, "tap_action")?.schema[0]?.selector).toMatchObject({
      ui_action: { default_action: "none" },
    });
    expect(field(editor, "tap_action")?.computeHelper()).toBe("Default: None");
  });

  it("shows Hide when inactive only when active is set and not blank", async () => {
    const withRule = await open();
    expect(field(withRule.editor, "hide_when_inactive")).toBeDefined();
    document.body.replaceChildren();
    for (const active of [undefined, "", "  "]) {
      const { editor } = await open({ type: "template", active });
      expect(field(editor, "hide_when_inactive")).toBeUndefined();
      document.body.replaceChildren();
    }
  });

  it("shows saved values and no placeholders in the controls", async () => {
    const { editor } = await open();
    expect(field(editor, "text")?.data.text).toBe("{{ 1 }}");
    expect(field(editor, "icon")?.data.icon).toBe("");
    expect(field(editor, "name")?.data.name).toBeUndefined();
    expect(field(editor, "color")?.data.color).toBeUndefined();
  });

  it("names the automatic value of an unset icon, name, and color", async () => {
    const { editor } = await open({ type: "template", entity: "light.a" });
    const helper = (name: string) => field(editor, name)?.computeHelper();
    expect(helper("icon")).toBe("Automatic: the entity's icon");
    expect(helper("name")).toBe("Automatic: Kitchen Lamp");
    expect(helper("color")).toBe("Neutral");
    expect(helper("text")).toBeUndefined();
    expect(helper("active")).toBeUndefined();
    expect(field(editor, "name")?.data.name).toBeUndefined();
  });

  it("treats a blank icon as unset, and gives a configured field a preview instead", async () => {
    const { editor } = await open();
    const helper = (name: string) => field(editor, name)?.computeHelper();
    // The blank icon is automatic; the rule item's color defaults to primary.
    expect(helper("icon")).toBe("Automatic: the entity's icon");
    expect(helper("color")).toBe("Automatic: primary color");
    expect(helper("text")).toBeUndefined();
    expect(previews(editor).text).toMatch(/^Result: /);
  });

  it("previews each configured field under it and none for an unset one", async () => {
    const { editor } = await open();
    expect(Object.keys(previews(editor)).sort()).toEqual(["active", "text"]);
    expect(previews(editor).active).toBe("Result: false");
    expect(root(editor).querySelector(".template-preview[role]")).toBeNull();
  });

  it("follows hass: the preview recomputes on every state change", async () => {
    const { editor } = await open();
    vi.mocked(renderTemplateValue).mockImplementation(() => true);
    editor.hass = makeHass([stateObject("light.a", "on")]);
    await editor.updateComplete;
    expect(previews(editor).active).toBe("Result: true");
  });

  it("names the default an empty result falls back to", async () => {
    vi.mocked(renderTemplateValue).mockImplementation(() => "");
    const { editor } = await open({
      type: "template",
      entity: "light.a",
      icon: "{{ x }}",
      name: "{{ x }}",
    });
    expect(previews(editor)).toEqual({
      icon: "Empty: using the entity's icon",
      name: "Empty: using the entity's name",
    });
  });

  it("shows a field's warning under it, below its preview", async () => {
    vi.mocked(renderTemplateValue).mockImplementation(() => {
      throw new Error("boom");
    });
    const { editor } = await open({
      type: "template",
      color: "{{ x }}",
    });
    const form = field(editor, "color")!;
    const wrapper = form.parentElement!;
    expect(wrapper.querySelector(".template-preview")?.textContent).toContain(
      "Not rendered",
    );
    const warning = wrapper.querySelector(".warning");
    expect(warning?.textContent).toContain("template could not be rendered");
    expect(
      wrapper
        .querySelector(".template-preview")!
        .compareDocumentPosition(warning!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Plain text, never an alert that would announce on every state change.
    expect(root(editor).querySelector("[role=alert]")).toBeNull();
  });

  it("links the ha-nunjucks function list", async () => {
    const { editor } = await open();
    const link = root(editor).querySelector<HTMLAnchorElement>(".note a");
    expect(link?.getAttribute("href")).toBe(
      "https://github.com/Nerwyn/ha-nunjucks",
    );
    expect(link?.rel).toContain("noopener");
  });

  it("shows the engine diagnostic and no previews while the engine is missing", async () => {
    const { editor } = await open();
    vi.stubGlobal("haNunjucks", undefined);
    editor.hass = makeHass([stateObject("light.a", "on")]);
    await editor.updateComplete;
    expect(root(editor).querySelector(".diagnostic")?.textContent).toContain(
      "Template engine unavailable",
    );
    expect(previews(editor)).toEqual({});
    expect(field(editor, "text")).toBeDefined();
  });

  it("writes a typed template and removes the key when it is cleared", async () => {
    const { editor, emitted } = await open();
    change(editor, "text", "{{ 5 }}");
    expect(emitted.at(-1)).toEqual(feature([{ ...template, text: "{{ 5 }}" }]));
    change(editor, "text", "");
    const last = emitted.at(-1)!.items as Record<string, unknown>[];
    expect(last[0]).not.toHaveProperty("text");
    expect(last[0]).toMatchObject({ icon: "", mystery: [1] });
  });

  it("keeps an existing blank through an unrelated edit and writes no blank", async () => {
    const { editor, emitted } = await open();
    change(editor, "name", "Door");
    expect(emitted.at(-1)).toEqual(feature([{ ...template, name: "Door" }]));
    // The selector re-emitting its blank value is not an edit.
    emitted.length = 0;
    change(editor, "icon", "");
    change(editor, "color", undefined);
    expect(emitted).toHaveLength(0);
  });

  it("clears the entity by removing the key, without a diagnostic", async () => {
    const { editor, emitted } = await open();
    change(editor, "entity", "");
    const item = (emitted.at(-1)!.items as Record<string, unknown>[])[0]!;
    expect(item).not.toHaveProperty("entity");
    expect(root(editor).querySelector(".diagnostic")).toBeNull();
  });

  it("toggles Hide when inactive and clears the key when turned off", async () => {
    const { editor, emitted } = await open();
    change(editor, "hide_when_inactive", true);
    expect(emitted.at(-1)).toEqual(
      feature([{ ...template, hide_when_inactive: true }]),
    );
    await editor.updateComplete;
    change(editor, "hide_when_inactive", false);
    expect(emitted.at(-1)).toEqual(feature([template]));
  });

  it("writes More info only when picked, and drops a blank navigation path", async () => {
    const { editor, emitted } = await open();
    change(editor, "tap_action", { action: "more-info" });
    expect(emitted.at(-1)).toEqual(
      feature([{ ...template, tap_action: { action: "more-info" } }]),
    );
    await editor.updateComplete;
    change(editor, "tap_action", { action: "navigate", navigation_path: "" });
    expect(
      (emitted.at(-1)!.items as Record<string, unknown>[])[0]!.tap_action,
    ).toEqual({ action: "navigate" });
    await editor.updateComplete;
    change(editor, "tap_action", undefined);
    expect(emitted.at(-1)).toEqual(feature([template]));
  });

  it("shows the visibility summary and warnings for YAML-only fields", async () => {
    const { editor } = await open({
      ...template,
      style_vars: { "--area-hub-status-gap": "4px" },
    });
    const yaml = root(editor).querySelector(".yaml")?.textContent ?? "";
    expect(yaml).toContain("Shown only when 1 condition is met");
    expect(yaml).toContain("items[0].style_vars");
  });

  it("shows no template fields' own warnings in the YAML section", async () => {
    const { editor } = await open({ type: "template", entity: "nope" });
    expect(root(editor).querySelector(".yaml")?.textContent).not.toContain(
      "Invalid entity ID",
    );
    expect(
      field(editor, "entity")?.parentElement?.querySelector(".warning")
        ?.textContent,
    ).toContain("Invalid entity ID");
  });
});

describe("type changes", () => {
  const entityItem = {
    type: "entity",
    entity: "light.a",
    state_content: "state",
    active_states: ["off"],
    icon: "mdi:home",
    name: [{ type: "area" }],
    color: "red",
    hide_when_inactive: true,
    tap_action: { action: "none" },
    visibility: [{ condition: "state", state: "on" }],
    style_vars: { "--area-hub-status-gap": "4px" },
    mystery: { keep: true },
  };
  const open = async (item: Record<string, unknown>) => {
    vi.stubGlobal("haNunjucks", { env: {} });
    const mounted = await mount(feature([item]));
    rows(mounted.editor)[0]!.click();
    await mounted.editor.updateComplete;
    return mounted;
  };
  const switchTo = async (
    mounted: Awaited<ReturnType<typeof open>>,
    value: unknown,
  ) => {
    change(mounted.editor, "type", value);
    await mounted.editor.updateComplete;
  };
  const lastItem = (emitted: Record<string, unknown>[]) =>
    (emitted.at(-1)!.items as Record<string, unknown>[])[0]!;

  it("offers Entity and Template, required so it cannot be cleared", async () => {
    const { editor } = await open(entityItem);
    const schema = field(editor, "type")!.schema[0]!;
    expect(schema).toMatchObject({ required: true });
    expect(schema.selector).toEqual({
      select: {
        mode: "dropdown",
        options: [
          { value: "entity", label: "Entity" },
          { value: "template", label: "Template" },
        ],
      },
    });
  });

  it("changes only the type, keeping the entity, common fields, and dormant fields", async () => {
    const mounted = await open(entityItem);
    await switchTo(mounted, "template");
    expect(lastItem(mounted.emitted)).toEqual({
      ...entityItem,
      type: "template",
    });
    expect(field(mounted.editor, "text")).toBeDefined();
    expect(field(mounted.editor, "state_content")).toBeUndefined();
    // The kept entity shows in the template item's picker.
    expect(field(mounted.editor, "entity")?.data.entity).toBe("light.a");
  });

  it("does not convert fields between types", async () => {
    const mounted = await open(entityItem);
    await switchTo(mounted, "template");
    const item = lastItem(mounted.emitted);
    expect(item).not.toHaveProperty("text");
    expect(item.state_content).toBe("state");
    expect(item).not.toHaveProperty("active");
    expect(item.active_states).toEqual(["off"]);
  });

  it("restores the entity fields when switching back, with the template fields kept dormant", async () => {
    const mounted = await open(entityItem);
    await switchTo(mounted, "template");
    change(mounted.editor, "text", "{{ 1 }}");
    change(mounted.editor, "active", "{{ 2 }}");
    await switchTo(mounted, "entity");
    expect(lastItem(mounted.emitted)).toEqual({
      ...entityItem,
      text: "{{ 1 }}",
      active: "{{ 2 }}",
    });
    expect(field(mounted.editor, "state_content")?.data.state_content).toBe(
      true,
    );
    expect(field(mounted.editor, "active_states")?.data.active_states).toEqual([
      "off",
    ]);
    expect(field(mounted.editor, "text")).toBeUndefined();
  });

  it("warns for name parts on a template item, and clears the warning when switching back", async () => {
    const mounted = await open(entityItem);
    await switchTo(mounted, "template");
    const warning = () =>
      field(mounted.editor, "name")?.parentElement?.querySelector(".warning")
        ?.textContent ?? "";
    expect(warning()).toContain("name parts work only on entity items");
    // The control is empty, and the saved parts are untouched.
    expect(field(mounted.editor, "name")?.data.name).toBeUndefined();
    expect(lastItem(mounted.emitted).name).toEqual([{ type: "area" }]);
    await switchTo(mounted, "entity");
    expect(root(mounted.editor).textContent).not.toContain("name parts work");
  });

  it("warns for a templated icon on an entity item, and uses it again on a template item", async () => {
    const mounted = await open({
      type: "template",
      entity: "light.a",
      icon: "{{ 'mdi:star' }}",
    });
    await switchTo(mounted, "entity");
    const warning = () =>
      field(mounted.editor, "icon")?.parentElement?.querySelector(".warning")
        ?.textContent ?? "";
    expect(warning()).toContain("Templates work only on template items");
    // The control shows nothing and the template is never displayed as an icon.
    expect(field(mounted.editor, "icon")?.data.icon).toBeUndefined();
    expect(lastItem(mounted.emitted).icon).toBe("{{ 'mdi:star' }}");
    expect(root(mounted.editor).querySelector(".preview")).toBeNull();
    await switchTo(mounted, "template");
    expect(warning()).toBe("");
    expect(field(mounted.editor, "icon")?.data.icon).toBe("{{ 'mdi:star' }}");
  });

  it("shows the stub's diagnostic when a template item without an entity becomes an entity item", async () => {
    const mounted = await open({ type: "template", text: "{{ 1 }}" });
    await switchTo(mounted, "entity");
    expect(
      root(mounted.editor).querySelector(".diagnostic")?.textContent,
    ).toContain("entity: is required");
    expect(lastItem(mounted.emitted)).toEqual({
      type: "entity",
      text: "{{ 1 }}",
    });
  });

  it("warns that a kept Hide when inactive is ignored on an item without a rule", async () => {
    const mounted = await open(entityItem);
    await switchTo(mounted, "template");
    expect(root(mounted.editor).querySelector(".yaml")?.textContent).toContain(
      "items[0].hide_when_inactive",
    );
    expect(lastItem(mounted.emitted).hide_when_inactive).toBe(true);
  });

  it("keeps the item open after a type change", async () => {
    const mounted = await open(entityItem);
    await switchTo(mounted, "template");
    expect(back(mounted.editor)).toBeDefined();
    expect(rows(mounted.editor)).toHaveLength(0);
  });

  it.each([undefined, null, "", "area", "nope", 3])(
    "ignores %s as a type, keeping the item as it is",
    async (value) => {
      const mounted = await open(entityItem);
      await switchTo(mounted, value);
      expect(mounted.emitted).toHaveLength(0);
    },
  );

  it("does nothing when the same type is chosen again", async () => {
    const mounted = await open(entityItem);
    await switchTo(mounted, "entity");
    expect(mounted.emitted).toHaveLength(0);
  });

  it("returns to the list when YAML changes the open item after a switch", async () => {
    const mounted = await open(entityItem);
    await switchTo(mounted, "template");
    // The editor's own echo keeps the item open.
    mounted.editor.setConfig(mounted.emitted.at(-1));
    await mounted.editor.updateComplete;
    expect(back(mounted.editor)).toBeDefined();
  });
});

describe("other items in the item view", () => {
  it("shows a template item's type, warnings, and visibility summary", async () => {
    const { editor } = await mount(
      feature([
        {
          type: "template",
          entity: "light.a",
          icon: "mdi:x",
          visibility: [{ condition: "state", state: "on" }],
        },
      ]),
    );
    rows(editor)[0]!.click();
    await editor.updateComplete;
    expect(field(editor, "type")?.data.type).toBe("template");
    expect(text(editor)).toContain("Shown only when 1 condition is met");
  });

  it("gives the reserved area type a diagnostic and no Type selector", async () => {
    const item = { type: "area", area: "kitchen" };
    const { editor, emitted } = await mount(feature([item]));
    rows(editor)[0]!.click();
    await editor.updateComplete;
    expect(field(editor, "type")).toBeUndefined();
    expect(root(editor).querySelector(".diagnostic")?.textContent).toContain(
      "unsupported item type",
    );
    expect(emitted).toHaveLength(0);
  });

  it("gives an entry that is not an object a diagnostic and no controls", async () => {
    const { editor } = await mount(feature(["text"]));
    rows(editor)[0]!.click();
    await editor.updateComplete;
    expect(root(editor).querySelector(".diagnostic")?.textContent).toContain(
      "must be an object",
    );
    expect(root(editor).querySelectorAll("ha-form")).toHaveLength(0);
  });
});

describe("changes made outside the editor", () => {
  const items = [
    { type: "entity", entity: "light.a" },
    { type: "entity", entity: "light.b" },
    { type: "entity", entity: "sensor.t" },
  ];
  const openSecond = async () => {
    const mounted = await mount(feature(items));
    button(mounted.editor, "Edit Kitchen Porch").click();
    await mounted.editor.updateComplete;
    return mounted;
  };
  const isOpen = (editor: Element) =>
    root(editor).querySelector(".back") !== null;

  it("keeps the open item open when another item is edited in YAML", async () => {
    const { editor } = await openSecond();
    editor.setConfig(
      feature([
        { type: "entity", entity: "light.a", icon: "mdi:x" },
        items[1],
        items[2],
      ]),
    );
    await editor.updateComplete;
    expect(isOpen(editor)).toBe(true);
  });

  it("returns to the list when items are removed, added, or reordered", async () => {
    for (const next of [
      [items[0], items[1]],
      [...items, { type: "entity" }],
      [items[1], items[0], items[2]],
    ]) {
      document.body.replaceChildren();
      const { editor } = await openSecond();
      editor.setConfig(feature(next));
      await editor.updateComplete;
      expect(isOpen(editor)).toBe(false);
      expect(root(editor).querySelector("ul")).not.toBeNull();
    }
  });

  it("returns to the list when the open item itself is edited in YAML", async () => {
    const { editor } = await openSecond();
    editor.setConfig(
      feature([
        items[0],
        { type: "entity", entity: "light.b", icon: "mdi:x" },
        items[2],
      ]),
    );
    await editor.updateComplete;
    expect(isOpen(editor)).toBe(false);
  });

  it("ignores the editor's own echo, even for the open item", async () => {
    const { editor, emitted } = await openSecond();
    change(editor, "icon", "mdi:lamp");
    await settle(editor);
    editor.setConfig(structuredClone(emitted.at(-1)!));
    await editor.updateComplete;
    expect(isOpen(editor)).toBe(true);
    expect(field(editor, "icon")?.data.icon).toBe("mdi:lamp");
  });

  it("keeps the item open through consecutive edits of its own", async () => {
    const { editor, emitted } = await openSecond();
    change(editor, "icon", "mdi:lamp");
    await settle(editor);
    change(editor, "color", "red");
    await settle(editor);
    editor.setConfig(structuredClone(emitted.at(-1)!));
    await editor.updateComplete;
    expect(isOpen(editor)).toBe(true);
  });

  it("starts on the list when Home Assistant recreates the element", async () => {
    const { editor } = await openSecond();
    const fresh = document.createElement(
      "area-hub-status-editor",
    ) as AreaHubStatusEditor;
    fresh.hass = hass;
    fresh.setConfig(feature(items));
    document.body.append(fresh);
    await settle(fresh);
    expect(isOpen(editor)).toBe(true);
    expect(isOpen(fresh)).toBe(false);
  });
});

describe("recovery", () => {
  it("explains a malformed feature and edits nothing", async () => {
    const { editor, emitted } = await mount({ type, items: "nope" });
    expect(text(editor)).toContain("items: must be a list");
    expect(root(editor).querySelector("ha-form")).toBeNull();
    expect(emitted).toHaveLength(0);
  });

  it("explains a configuration that is not an object", async () => {
    const { editor } = await mount("nope");
    expect(text(editor)).toContain("must be an object");
  });

  it("renders before hass arrives, and previews once it does", async () => {
    const { editor } = await mount(
      feature([{ type: "entity", entity: "light.a" }]),
      false,
    );
    expect(rows(editor)).toHaveLength(1);
    expect(rows(editor)[0]?.querySelector(".preview ha-state-icon")).toBeNull();
    editor.hass = hass;
    await editor.updateComplete;
    expect(
      rows(editor)[0]?.querySelector(".preview ha-state-icon"),
    ).not.toBeNull();
  });

  it("round-trips unknown keys, dormant fields, and style maps through list changes", async () => {
    const items = [
      {
        type: "entity",
        entity: "light.a",
        text: "{{ 1 }}",
        mystery: [1],
        state_content: ["last_changed"],
        style_vars: { "--area-hub-status-active-color": "red" },
      },
      { type: "entity", entity: "light.b" },
    ];
    const { editor, emitted } = await mount(
      feature(items, { style_vars: { "--x": "1" }, other: true }),
    );
    button(editor, "Move Kitchen Lamp down").click();
    expect(emitted.at(-1)).toEqual(
      feature([items[1], items[0]], {
        style_vars: { "--x": "1" },
        other: true,
      }),
    );
    expect((emitted.at(-1)!.items as unknown[])[1]).toBe(items[0]);
  });
});

describe("item header actions", () => {
  type YamlEditor = HTMLElement & { defaultValue: unknown };
  beforeEach(() => {
    if (!customElements.get("ha-yaml-editor"))
      customElements.define("ha-yaml-editor", class extends HTMLElement {});
  });
  afterEach(() => vi.restoreAllMocks());
  const toggles = (editor: Element) =>
    root(editor).querySelectorAll(
      'button[aria-label="Show code editor"], button[aria-label="Show visual editor"]',
    );
  const items = [
    { type: "entity", entity: "light.a", extra: { keep: true } },
    { type: "template", icon: "mdi:home" },
  ];
  const yamlEditor = (editor: Element) =>
    root(editor).querySelector<YamlEditor>("ha-yaml-editor");
  const edit = (editor: Element, detail: Record<string, unknown>) =>
    yamlEditor(editor)!.dispatchEvent(
      new CustomEvent("value-changed", { detail, bubbles: true }),
    );
  async function openItem(index: number, config = feature(items)) {
    const mounted = await mount(config);
    rows(mounted.editor)[index]!.click();
    await mounted.editor.updateComplete;
    return mounted;
  }

  it("links to the documentation for the open item's type", async () => {
    const entity = await openItem(0);
    const link = root(entity.editor).querySelector<HTMLAnchorElement>(
      'a[aria-label="Documentation"]',
    )!;
    expect(link.href).toMatch(/#entity-items$/);
    expect(link.target).toBe("_blank");
    expect(link.rel).toContain("noopener");
    document.body.replaceChildren();
    const template = await openItem(1);
    expect(
      root(template.editor).querySelector<HTMLAnchorElement>(
        'a[aria-label="Documentation"]',
      )!.href,
    ).toMatch(/#template-items$/);
  });

  it("toggles between the controls and only that item's YAML", async () => {
    const { editor } = await openItem(0);
    expect(yamlEditor(editor)).toBeNull();
    expect(field(editor, "entity")).toBeDefined();
    button(editor, "Show code editor").click();
    await editor.updateComplete;
    expect(yamlEditor(editor)!.defaultValue).toEqual(items[0]);
    expect(field(editor, "entity")).toBeUndefined();
    expect(field(editor, "type")).toBeUndefined();
    button(editor, "Show visual editor").click();
    await editor.updateComplete;
    expect(yamlEditor(editor)).toBeNull();
    expect(field(editor, "entity")).toBeDefined();
  });

  it("saves valid YAML into that item only, keeping the other items and keys", async () => {
    const { editor, emitted } = await openItem(0);
    button(editor, "Show code editor").click();
    await editor.updateComplete;
    const edited = { type: "entity", entity: "light.b", other: 1 };
    edit(editor, { value: edited, isValid: true });
    await editor.updateComplete;
    expect(emitted.at(-1)).toEqual(feature([edited, items[1]]));
    // The item stays open in its YAML view after its own change.
    expect(yamlEditor(editor)!.defaultValue).toEqual(edited);
    expect(back(editor)).toBeDefined();
  });

  it("does not save an unchanged echo", async () => {
    const { editor, emitted } = await openItem(0);
    button(editor, "Show code editor").click();
    await editor.updateComplete;
    edit(editor, { value: { ...items[0] }, isValid: true });
    expect(emitted).toEqual([]);
  });

  it("saves nothing while the YAML is invalid, then recovers", async () => {
    const { editor, emitted } = await openItem(0);
    button(editor, "Show code editor").click();
    await editor.updateComplete;
    edit(editor, { isValid: false, errorMsg: "Bad indentation" });
    await editor.updateComplete;
    expect(emitted).toEqual([]);
    expect(root(editor).querySelector('[role="alert"]')!.textContent).toContain(
      "Bad indentation",
    );
    edit(editor, { value: "just text", isValid: true });
    await editor.updateComplete;
    expect(emitted).toEqual([]);
    expect(root(editor).querySelector('[role="alert"]')!.textContent).toContain(
      "must be a mapping",
    );
    edit(editor, { value: { type: "template" }, isValid: true });
    await editor.updateComplete;
    expect(emitted.at(-1)).toEqual(feature([{ type: "template" }, items[1]]));
    expect(root(editor).querySelector('[role="alert"]')).toBeNull();
  });

  it("returns to the controls when the item is closed and reopened", async () => {
    const { editor } = await openItem(0);
    button(editor, "Show code editor").click();
    await editor.updateComplete;
    root(editor).querySelector<HTMLButtonElement>(".back")!.click();
    await editor.updateComplete;
    root(editor)
      .querySelector<HTMLButtonElement>('button[aria-label^="Edit "]')!
      .click();
    await editor.updateComplete;
    expect(yamlEditor(editor)).toBeNull();
    expect(field(editor, "entity")).toBeDefined();
  });

  it("offers no code toggle for an item that is not a mapping", async () => {
    const { editor } = await openItem(0, feature(["oops"]));
    expect(
      root(editor).querySelector('a[aria-label="Documentation"]'),
    ).not.toBeNull();
    expect(toggles(editor)).toHaveLength(0);
  });

  it("hides the code toggle when Home Assistant's YAML editor is unavailable", async () => {
    vi.spyOn(customElements, "get").mockImplementation((name) =>
      name === "ha-yaml-editor" ? undefined : HTMLElement,
    );
    const { editor } = await openItem(0);
    expect(toggles(editor)).toHaveLength(0);
    vi.restoreAllMocks();
  });

  it("keeps the YAML view when its edit changes the item's type", async () => {
    const { editor, emitted } = await openItem(0);
    button(editor, "Show code editor").click();
    await editor.updateComplete;
    edit(editor, {
      value: { type: "mystery", entity: "light.a" },
      isValid: true,
    });
    await editor.updateComplete;
    expect(emitted.at(-1)).toEqual(
      feature([{ type: "mystery", entity: "light.a" }, items[1]]),
    );
    expect(yamlEditor(editor)).not.toBeNull();
    expect(
      root(editor)
        .querySelector<HTMLAnchorElement>('a[aria-label="Documentation"]')!
        .href.endsWith("#item-types"),
    ).toBe(true);
  });

  it("shows the item's warnings under the YAML", async () => {
    const warned = [
      { type: "entity", entity: "light.a", name_parts: "oops", tap_action: 3 },
    ];
    const form = await openItem(0, feature(warned));
    const formWarnings = root(form.editor).querySelectorAll(".warning").length;
    button(form.editor, "Show code editor").click();
    await form.editor.updateComplete;
    expect(formWarnings).toBeGreaterThan(0);
    expect(
      root(form.editor).querySelectorAll(".warning").length,
    ).toBeGreaterThan(0);
  });

  it("rejects empty text and clears the error on toggling or closing", async () => {
    const { editor, emitted } = await openItem(0);
    button(editor, "Show code editor").click();
    await editor.updateComplete;
    edit(editor, { value: "", isValid: true });
    await editor.updateComplete;
    expect(emitted).toEqual([]);
    expect(root(editor).querySelector('[role="alert"]')).not.toBeNull();
    button(editor, "Show visual editor").click();
    await editor.updateComplete;
    button(editor, "Show code editor").click();
    await editor.updateComplete;
    expect(root(editor).querySelector('[role="alert"]')).toBeNull();
    edit(editor, { isValid: false, errorMsg: "Bad" });
    await editor.updateComplete;
    root(editor).querySelector<HTMLButtonElement>(".back")!.click();
    await editor.updateComplete;
    root(editor)
      .querySelector<HTMLButtonElement>('button[aria-label^="Edit "]')!
      .click();
    await editor.updateComplete;
    button(editor, "Show code editor").click();
    await editor.updateComplete;
    expect(root(editor).querySelector('[role="alert"]')).toBeNull();
  });

  it("leaves the YAML view when a change elsewhere closes the open item", async () => {
    const { editor } = await openItem(0);
    button(editor, "Show code editor").click();
    await editor.updateComplete;
    editor.setConfig(feature([{ ...items[0], changed: true }, items[1]]));
    await editor.updateComplete;
    expect(yamlEditor(editor)).toBeNull();
    expect(rows(editor)).toHaveLength(2);
    // Reopening the same item starts in the controls, not the old YAML view.
    rows(editor)[0]!.click();
    await editor.updateComplete;
    expect(yamlEditor(editor)).toBeNull();
  });

  it("keeps the YAML view when the editor's own change is echoed back", async () => {
    const { editor, emitted } = await openItem(0);
    button(editor, "Show code editor").click();
    await editor.updateComplete;
    edit(editor, {
      value: { type: "entity", entity: "light.b" },
      isValid: true,
    });
    await editor.updateComplete;
    editor.setConfig(emitted.at(-1));
    await editor.updateComplete;
    expect(yamlEditor(editor)).not.toBeNull();
  });
});
