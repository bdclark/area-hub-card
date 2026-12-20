import { AreaHubCardEditor } from "../../../src/card/editor/area-hub-card-editor";
import { FormField } from "../../../src/card/editor/editor-form";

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
export function field(editor: AreaHubCardEditor, name: string) {
  return form(editor).schema.find((item) => item.name === name);
}
