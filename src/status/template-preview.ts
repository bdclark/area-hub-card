import { isTemplateEngineReady } from "../template-render";
import { entityStateOf, narrowHass } from "./hass";
import {
  defaultTemplateIcon,
  defaultTemplateName,
  notFoundIcon,
  unavailableChipText,
} from "./identity";
import {
  renderActive,
  renderColor,
  renderIcon,
  renderName,
  renderText,
} from "./template-fields";
import type { TemplateField, TemplateItemConfig } from "./template-item-config";

export type PreviewKey = "text" | "active" | "icon" | "name" | "color";

/** The saved entity's state: found, valid but missing, or no entity at all. */
export type EntityPresence = "found" | "missing" | "none";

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

function defaultIconUse(presence: EntityPresence): string {
  if (presence === "found") return "using the entity's icon";
  return presence === "missing"
    ? `using the not-found icon (${notFoundIcon})`
    : `using the default icon (${defaultTemplateIcon})`;
}

function defaultNameUse(
  presence: EntityPresence,
  entityId: string | undefined,
): string {
  if (presence === "found") return "using the entity's name";
  return presence === "missing" && entityId
    ? `using the entity ID (${entityId})`
    : `using "${defaultTemplateName}"`;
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
  const presence: EntityPresence = !item.entityId
    ? "none"
    : hass && entityStateOf(hass, item.entityId)
      ? "found"
      : "missing";
  const context = item.entityId ? { entity: item.entityId } : {};
  const path = "";
  const result: Partial<Record<PreviewKey, string>> = {};

  if (configured(item.icon)) {
    const icon = renderIcon(rawHass, item.icon, context, path);
    result.icon = icon.value
      ? `Result: ${icon.value}`
      : fallbackText(!icon.problem, defaultIconUse(presence));
  }
  if (configured(item.name)) {
    const name = renderName(rawHass, item.name, context, path);
    result.name = name.value
      ? `Result: ${name.value}`
      : fallbackText(!name.problem, defaultNameUse(presence, item.entityId));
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
