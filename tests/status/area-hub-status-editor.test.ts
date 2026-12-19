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
import type { AreaHubStatusEditor } from "../../src/status/area-hub-status-editor";
import { ensureCardForm } from "../../src/ha-feature-host";
import { makeHass, stateObject } from "./hass-fixture";

vi.mock(import("../../src/ha-feature-host"), async (importOriginal) => ({
  ...(await importOriginal()),
  ensureCardForm: vi.fn(async () => {}),
}));

beforeAll(async () => {
  await import("../../src/status/area-hub-status-editor");
});
beforeEach(() => {
  vi.mocked(ensureCardForm).mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("CSS", { supports: () => true });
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
    expect(field(editor, "item_height")?.computeLabel()).toBe("Item height");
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

  it("offers the entity item's controls with the right labels", async () => {
    const { editor } = await open({ type: "entity", entity: "light.a" });
    expect(field(editor, "type")?.disabled).toBe(true);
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
    expect(field(editor, "active_states")?.schema[0]?.selector).toEqual({
      state: { entity_id: "light.a", multiple: true },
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
