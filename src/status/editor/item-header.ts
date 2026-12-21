import { isRecord } from "../../shared/is-record";

/**
 * Pure logic behind the item view's header actions: the documentation link and
 * the item's own code editor. Nothing here touches Lit or the DOM.
 */

const docs =
  "https://github.com/bdclark/area-hub-card/blob/main/docs/configuration.md";

/** The documentation section for an item of this type. */
export function itemDocsUrl(type: unknown): string {
  const section =
    type === "entity"
      ? "entity-items"
      : type === "template"
        ? "template-items"
        : "item-types";
  return `${docs}#${section}`;
}

/** What Home Assistant's YAML editor reports on each edit. */
export interface YamlEditDetail {
  value?: unknown;
  isValid?: boolean;
  errorMsg?: string;
}

export type ItemYamlResult =
  { item: Record<string, unknown> } | { error: string };

/**
 * Decide whether an edit of one item's YAML may be saved. The YAML view is the
 * escape hatch for settings the controls cannot show, so any mapping is kept;
 * the item's own diagnostics report what the card will not use. Text that does
 * not parse, or that is not a mapping, is never saved.
 */
export function acceptItemYaml(detail: YamlEditDetail): ItemYamlResult {
  if (detail.isValid === false)
    return { error: detail.errorMsg?.trim() || "The YAML is not valid" };
  if (!isRecord(detail.value))
    return { error: "An item must be a mapping of settings" };
  return { item: detail.value };
}
