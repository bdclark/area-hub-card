// Register the native types consumed by these tests, rather than treating every
// unregistered built-in as supported. FeatureDiagnostics uses the running registry.
export function registerNativeFeatures(): void {
  if (!customElements.get("hui-area-controls-card-feature")) {
    customElements.define(
      "hui-area-controls-card-feature",
      class extends HTMLElement {
        get _controls(): string[] {
          return ["light", "fan", "switch"];
        }
        setConfig(config: Record<string, unknown>): void {
          if ("controls" in config && !Array.isArray(config.controls)) {
            throw new Error("controls must be a list");
          }
        }
      },
    );
  }
  if (!customElements.get("hui-toggle-card-feature")) {
    customElements.define(
      "hui-toggle-card-feature",
      class extends HTMLElement {
        setConfig(): void {}
      },
    );
  }
}
