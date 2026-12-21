import { AreaHubCardEditor } from "../../../src/card/editor/area-hub-card-editor";
import {
  FormField,
  FormSchemaEntry,
} from "../../../src/card/editor/editor-form";

export function form(editor: AreaHubCardEditor) {
  const element = editor.shadowRoot?.querySelector("ha-form") as HTMLElement & {
    data: Record<string, unknown>;
    schema: FormField[];
    computeHelper: (field: FormField) => string | undefined;
  };
  if (!element) throw new Error("Expected Home Assistant form");
  return element;
}
export function change(
  editor: AreaHubCardEditor,
  patch: Record<string, unknown>,
) {
  const element = form(editor);
  element.dispatchEvent(
    new CustomEvent("value-changed", {
      bubbles: true,
      composed: true,
      detail: { value: { ...element.data, ...patch } },
    }),
  );
}
export function forms(editor: AreaHubCardEditor) {
  return [
    ...(editor.shadowRoot?.querySelectorAll("ha-form") ?? []),
  ] as (HTMLElement & { schema: FormSchemaEntry[] })[];
}
/** Finds a field in any form, including those nested in expandable groups. */
export function field(editor: AreaHubCardEditor, name: string) {
  return forms(editor)
    .flatMap((element) => element.schema)
    .flatMap((entry) => ("type" in entry ? entry.schema : [entry]))
    .find((item) => item.name === name);
}
