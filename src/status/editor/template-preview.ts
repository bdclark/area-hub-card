import { isTemplateEngineReady } from "../../shared/template-render";
import { narrowHass } from "../../shared/hass";
import {
  type TemplateIdentity,
  templateIdentity,
  unavailableChipText,
} from "../identity";
import {
  renderActive,
  renderColor,
  renderIcon,
  renderName,
  renderText,
} from "../template/template-fields";
import type {
  TemplateField,
  TemplateItemConfig,
} from "../template/template-item-config";

export type PreviewKey = "text" | "active" | "icon" | "name" | "color";

/**
 * Whether a field has something to preview. An omitted field shows its
 * placeholder instead, and an invalid one already has its warning.
 */
function configured(field: TemplateField): boolean {
  return field.kind === "literal" || field.kind === "template";
}

function fallbackText(rendered: boolean, replacement: string): string {
  // A render problem has its own warning; this line only says what is shown.
  return `${rendered ? "Empty" : "Not rendered"}: ${replacement}`;
}

/** How a preview says which automatic icon replaces an empty result. */
function defaultIconUse(identity: TemplateIdentity): string {
  switch (identity.source) {
    case "entity":
      return "using the entity's icon";
    case "not-found":
      return `using the not-found icon (${identity.icon})`;
    case "none":
      return `using the default icon (${identity.icon})`;
  }
}

/** How a preview says which automatic name replaces an empty result. */
function defaultNameUse(identity: TemplateIdentity): string {
  switch (identity.source) {
    case "entity":
      return "using the entity's name";
    case "not-found":
      return `using the entity ID (${identity.name})`;
    case "none":
      return `using "${identity.name}"`;
  }
}

export type DefaultKey = "icon" | "name" | "color";

/**
 * What an unset Icon, Name, or Color field uses instead, shown under the empty
 * field so the automatic value is visible without being saved. A blank
 * literal counts as unset. A configured field has its own preview, and an
 * invalid one a warning that names its fallback, so neither gets a line here.
 * Nothing is said before states load, when a present entity would look
 * missing, or while the engine is missing, when the item renders nothing.
 */
export function templateFieldDefaults(
  item: TemplateItemConfig,
  rawHass: unknown,
): Partial<Record<DefaultKey, string>> {
  const hass = narrowHass(rawHass);
  if (!hass || !isTemplateEngineReady()) return {};
  const identity = templateIdentity(hass, item.entityId);
  const result: Partial<Record<DefaultKey, string>> = {};
  if (item.icon.kind === "omitted")
    result.icon =
      identity.source === "entity"
        ? "Automatic: the entity's icon"
        : identity.source === "not-found"
          ? `Automatic: ${identity.icon} (entity not found)`
          : `Automatic: ${identity.icon}`;
  if (item.name.kind === "omitted") result.name = `Automatic: ${identity.name}`;
  if (item.color.kind === "omitted")
    result.color =
      item.active.kind === "none" ? "Neutral" : "Automatic: primary color";
  return result;
}

/**
 * What each template field renders to right now, one line per configured
 * field, drawn with the same functions as the dashboard so the editor never
 * disagrees with it. A field that renders empty says which default replaces it
 * rather than showing a blank line, and `active` shows the resolved boolean,
 * so a template that is always false is visible while editing.
 */
export function previewTemplateFields(
  item: TemplateItemConfig,
  rawHass: unknown,
): Partial<Record<PreviewKey, string>> {
  // Without the engine the item shows a diagnostic and nothing renders.
  if (!isTemplateEngineReady()) return {};
  const hass = narrowHass(rawHass);
  const identity = templateIdentity(hass, item.entityId);
  const context = item.entityId ? { entity: item.entityId } : {};
  const path = "";
  const result: Partial<Record<PreviewKey, string>> = {};

  if (configured(item.icon)) {
    const icon = renderIcon(rawHass, item.icon, context, path);
    result.icon = icon.value
      ? `Result: ${icon.value}`
      : fallbackText(!icon.problem, defaultIconUse(identity));
  }
  if (configured(item.name)) {
    const name = renderName(rawHass, item.name, context, path);
    result.name = name.value
      ? `Result: ${name.value}`
      : fallbackText(!name.problem, defaultNameUse(identity));
  }
  if (configured(item.color)) {
    const color = renderColor(rawHass, item.color, context, path);
    result.color = color.value
      ? `Result: ${color.value}`
      : fallbackText(!color.problem, "using the default color");
  }
  if (configured(item.text)) {
    const text = renderText(rawHass, item.text, context, path);
    result.text = text.value
      ? `Result: ${text.value}`
      : fallbackText(!text.problem, `the chip shows ${unavailableChipText}`);
  }
  if (item.active.kind !== "none") {
    const active = renderActive(rawHass, item.active, context, path);
    result.active = `Result: ${active.value?.active === true}`;
  }
  return result;
}
