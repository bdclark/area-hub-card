import { isRecord } from "../config";
import { customFeatureTag } from "./feature-resolution";

interface CardHelpers {
  createCardElement(config: Record<string, unknown>): HTMLElement;
}

interface UpdatingElement extends HTMLElement {
  readonly updateComplete?: Promise<unknown>;
}

interface ConfigurableFeature extends HTMLElement {
  setConfig?: (config: Record<string, unknown>) => void;
}

interface AreaControlsElement extends HTMLElement {
  readonly _controls?: unknown;
}

interface FeatureErrorCard extends HTMLElement {
  readonly _config?: unknown;
}

interface AreaCardConstructor extends CustomElementConstructor {
  getConfigElement?: () => Promise<HTMLElement>;
}

declare global {
  interface Window {
    loadCardHelpers?: () => Promise<CardHelpers>;
  }
}

let areaLoad: Promise<void> | undefined;

async function loadAreaCard(): Promise<void> {
  if (!window.loadCardHelpers) {
    throw new Error("Home Assistant card helpers are unavailable");
  }
  const helpers = await window.loadCardHelpers();
  helpers.createCardElement({ type: "area", area: "kitchen" });
  await customElements.whenDefined("hui-area-card");
}

async function ensureAreaCard(): Promise<void> {
  if (customElements.get("hui-area-card")) return;
  areaLoad ??= loadAreaCard().catch((error: unknown) => {
    areaLoad = undefined;
    throw error;
  });
  await areaLoad;
}

export async function ensureFeatureHost(): Promise<void> {
  if (customElements.get("hui-card-features")) return;
  await ensureAreaCard();
  await customElements.whenDefined("hui-card-features");
}

export async function ensureFeatureEditor(): Promise<void> {
  if (customElements.get("hui-card-features-editor")) return;
  await ensureAreaCard();
  const areaClass = customElements.get("hui-area-card") as
    AreaCardConstructor | undefined;
  if (!areaClass?.getConfigElement) {
    throw new Error("Home Assistant Area Card editor is unavailable");
  }
  await areaClass.getConfigElement();
  await customElements.whenDefined("hui-card-features-editor");
}

export async function ensureCardForm(): Promise<void> {
  if (customElements.get("ha-form")) return;
  await ensureAreaCard();
  const areaClass = customElements.get("hui-area-card") as
    AreaCardConstructor | undefined;
  if (!areaClass?.getConfigElement) {
    throw new Error("Home Assistant Area Card editor is unavailable");
  }
  await areaClass.getConfigElement();
  await customElements.whenDefined("ha-form");
}

export function areaControlsForHost(
  feature: Record<string, unknown>,
): Record<string, unknown> {
  if (feature.type !== "area-controls" || "controls" in feature) return feature;
  // The native private getter lists the control types supported by this HA
  // version. Missing/changed internals fall back to native defaults, never YAML edits.
  try {
    const element = document.createElement(
      "hui-area-controls-card-feature",
    ) as AreaControlsElement;
    const controls = element._controls;
    return Array.isArray(controls) &&
      controls.every((item) => typeof item === "string")
      ? { ...feature, controls: [...controls] }
      : feature;
  } catch {
    return feature;
  }
}

export function probeFeature(
  feature: Record<string, unknown>,
  index: number,
): string | undefined {
  const tag =
    customFeatureTag(feature) ?? `hui-${feature.type as string}-card-feature`;
  if (!customElements.get(tag))
    return rejectedFeatureIssue(
      index,
      `Unknown type encountered: ${feature.type as string}`,
    );
  try {
    const element = document.createElement(tag) as ConfigurableFeature;
    // A third-party setConfig may normalize its argument; never lend it saved YAML.
    element.setConfig?.(areaControlsForHost(structuredClone(feature)));
  } catch (error) {
    return rejectedFeatureIssue(
      index,
      error instanceof Error ? error.message : "invalid nested configuration",
    );
  }
}

// Native feature DOM and private properties below are compatibility assumptions,
// not public HA APIs. Missing structure leaves native rendering untouched.
const measuredControls = new WeakMap<HTMLElement, string>();

export async function inspectFeatureHost(
  host: UpdatingElement,
  current: () => boolean,
  sizingKey?: string,
): Promise<string | undefined> {
  const active = () => host.isConnected && current();
  try {
    if (!active()) return;
    await host.updateComplete;
    if (!active()) return;
    const feature =
      host.shadowRoot?.querySelector<UpdatingElement>("hui-card-feature");
    if (!feature) return;
    await feature.updateComplete;
    const sameFeature = () =>
      active() &&
      host.shadowRoot?.querySelector("hui-card-feature") === feature;
    if (!sameFeature()) return;
    const controls = feature.shadowRoot?.querySelector<UpdatingElement>(
      "hui-area-controls-card-feature",
    );
    await controls?.updateComplete;
    if (!sameFeature()) return;
    // Native updates can replace their control subtree without replacing the host.
    if (
      controls !==
      feature.shadowRoot?.querySelector("hui-area-controls-card-feature")
    )
      return;
    const group = controls?.shadowRoot?.querySelector<HTMLElement>(
      "ha-control-button-group",
    );
    if (
      group &&
      (sizingKey === undefined || measuredControls.get(group) !== sizingKey)
    ) {
      sizeAreaControls(group);
      if (sizingKey !== undefined) measuredControls.set(group, sizingKey);
    }
    const error =
      feature.shadowRoot?.querySelector<FeatureErrorCard>("hui-error-card");
    if (!error) return;
    // hui-error-card exposes its rendered error through private _config.message.
    // If that shape changes, retain a generic indexed diagnostic.
    return isRecord(error._config) && typeof error._config.message === "string"
      ? error._config.message
      : "invalid nested configuration";
  } catch {
    // Native/third-party update promises can reject during teardown. Inspection
    // is best effort; keep their rendering and the remaining card usable.
    return;
  }
}

function sizeAreaControls(group: HTMLElement): void {
  const buttons = [...group.querySelectorAll("ha-control-button")];
  const first = buttons[0]?.getBoundingClientRect();
  const second = buttons[1]?.getBoundingClientRect();
  const gap =
    first && second
      ? Math.max(
          0,
          Math.max(first.left, second.left) -
            Math.min(first.right, second.right),
        )
      : 0;
  const minWidth = buttons.length * 40 + Math.max(0, buttons.length - 1) * gap;
  if (group.style.minWidth !== `${minWidth}px`)
    group.style.minWidth = `${minWidth}px`;
}

export function rejectedFeatureIssue(index: number, detail: string): string {
  // HA's native error text identifies unknown built-ins; other rejections refer
  // to the whole feature. Keep this message-prefix dependency in the adapter.
  const unknownType = detail.startsWith("Unknown type encountered:");
  return `features[${index}]${unknownType ? ".type" : ""}: ${detail.split("\n")[0]}; ${unknownType ? "choose a supported feature type" : "correct this feature in YAML"}.`;
}
