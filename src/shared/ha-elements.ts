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
