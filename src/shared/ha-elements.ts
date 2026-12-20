// Home Assistant defines its feature host, feature editor and ha-form lazily.
// There is no public API to request them, so these loaders create an Area card
// and load its editor, which defines them as a side effect.

interface CardHelpers {
  createCardElement(config: Record<string, unknown>): HTMLElement;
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

async function loadAreaCardEditor(): Promise<void> {
  await ensureAreaCard();
  const areaClass = customElements.get("hui-area-card") as
    AreaCardConstructor | undefined;
  if (!areaClass?.getConfigElement) {
    throw new Error("Home Assistant Area Card editor is unavailable");
  }
  await areaClass.getConfigElement();
}

async function ensureDefined(
  tag: string,
  load: () => Promise<void>,
): Promise<void> {
  if (customElements.get(tag)) return;
  await load();
  await customElements.whenDefined(tag);
}

export function ensureFeatureHost(): Promise<void> {
  return ensureDefined("hui-card-features", ensureAreaCard);
}

export function ensureFeatureEditor(): Promise<void> {
  return ensureDefined("hui-card-features-editor", loadAreaCardEditor);
}

export function ensureCardForm(): Promise<void> {
  return ensureDefined("ha-form", loadAreaCardEditor);
}
