import { css, html, LitElement, nothing } from "lit";
import {
  AreaHubConfig,
  IconStateSource,
  validateConfigField,
  TapAction,
} from "../config";
import { ensureCardForm, ensureFeatureEditor } from "../../shared/ha-elements";
import { FeatureDiagnostics } from "../features/feature-diagnostics";
import { EditorFeatures } from "./editor-features";
import { configValuesEqual } from "../../shared/config-equality";
import {
  EditorConfig,
  mergeEditorChange,
  readEditorConfig,
} from "./editor-config";
import { alertClassSuggestions } from "../alert-badge";
import { areaEntities, sensorClassSuggestions } from "../area-entities";
import { narrowHass } from "../../shared/hass";
import { isRecord } from "../../shared/is-record";
import { iconReferenceWarnings } from "../icon-state";
import { watchLabels } from "../label-registry";
import { NumericClassRegistry } from "../numeric-class-registry";
import { prepareCardStyleVars } from "../style-schema";

import {
  computeFormHelper,
  computeFormLabel,
  formData,
  formSchema,
  FormField,
} from "./editor-form";

interface EditDetail {
  subElementConfig?: { index?: number; type?: string };
}

export class AreaHubCardEditor extends LitElement {
  static override styles = css`
    .fields {
      display: grid;
      gap: 16px;
      margin-bottom: 20px;
    }
    .error {
      color: var(--error-color, #db4437);
      margin-bottom: 16px;
    }
  `;

  private config?: AreaHubConfig;
  private editorConfig?: EditorConfig;
  private readonly featureDiagnostics = new FeatureDiagnostics(() =>
    this.requestUpdate(),
  );
  private editorFeatures = new EditorFeatures([], []);
  private editorFeaturesKey = "";
  private projectedFeatures: readonly unknown[] | undefined;
  private _hass: unknown;
  private editorLoadGeneration = 0;
  private editorReady = false;
  private editorError: string | undefined;
  private numericClasses: readonly string[] | undefined;
  private readonly numericRegistry = new NumericClassRegistry((classes) => {
    this.numericClasses = classes;
    this.requestUpdate();
  });
  private draftSource: IconStateSource | undefined;
  private draftActions: Partial<
    Record<"tap_action" | "icon_tap_action", TapAction>
  > = {};
  private labels: ReadonlyMap<string, string> | undefined;
  private labelConnection: unknown;
  private stopLabels: (() => void) | undefined;

  get hass(): unknown {
    return this._hass;
  }

  set hass(value: unknown) {
    const old = this._hass;
    this._hass = value;
    this.requestUpdate("hass", old);
    this.watchLabels();
    this.numericRegistry.update(value);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.numericRegistry.connect();
    this.featureDiagnostics.setFeatures(this.config?.features ?? []);
    this.featureDiagnostics.connect();
    this.watchLabels();
    const generation = ++this.editorLoadGeneration;
    this.editorError = undefined;
    void Promise.all([ensureFeatureEditor(), ensureCardForm()])
      .then(() => {
        if (!this.isConnected || generation !== this.editorLoadGeneration)
          return;
        this.editorReady = true;
        this.requestUpdate();
      })
      .catch((error: unknown) => {
        if (!this.isConnected || generation !== this.editorLoadGeneration)
          return;
        this.editorError = String(error);
        this.requestUpdate();
      });
  }

  override disconnectedCallback(): void {
    this.editorLoadGeneration++;
    this.numericRegistry.disconnect();
    this.featureDiagnostics.disconnect();
    this.stopLabels?.();
    this.stopLabels = undefined;
    this.labelConnection = undefined;
    super.disconnectedCallback();
  }

  private watchLabels(): void {
    if (!this.isConnected) return;
    const needed =
      this.config &&
      (this.draftSource ?? this.config.icon_state_source ?? "area_lighting") ===
        "area_lighting";
    const connection =
      needed && isRecord(this.hass) ? this.hass.connection : undefined;
    if (connection === this.labelConnection) return;
    this.stopLabels?.();
    this.stopLabels = undefined;
    this.labelConnection = connection;
    this.labels = undefined;
    if (!connection) return;
    this.stopLabels = watchLabels(this.hass, (labels) => {
      this.labels = labels;
      this.requestUpdate();
    });
  }

  setConfig(value: unknown): void {
    const echoed = configValuesEqual(value, this.editorConfig?.saved);
    this.editorConfig = readEditorConfig(value);
    this.config = this.editorConfig.controls;
    this.styles = prepareCardStyleVars(this.config.style_vars);
    this.featureDiagnostics.setFeatures(this.config.features ?? []);
    if (!echoed) {
      this.draftSource = undefined;
      this.draftActions = {};
    }
    this.watchLabels();
    this.requestUpdate();
  }

  private emitConfig(config: AreaHubConfig): void {
    if (!this.config || !this.editorConfig) return;
    const saved = mergeEditorChange(
      this.editorConfig.saved,
      this.config,
      config,
    );
    if (configValuesEqual(saved, this.editorConfig.saved)) return;
    this.editorConfig = readEditorConfig(saved);
    this.config = this.editorConfig.controls;
    this.styles = prepareCardStyleVars(this.config.style_vars);
    this.featureDiagnostics.setFeatures(this.config.features ?? []);
    this.watchLabels();
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        bubbles: true,
        composed: true,
        detail: { config: saved },
      }),
    );
    this.requestUpdate();
  }

  private styles = prepareCardStyleVars();

  private displayedData: Record<string, unknown> = {};
  private displayedSchema: FormField[] = [];
  private displayedSchemaKey = "";

  private onFormChanged(event: CustomEvent<{ value: unknown }>): void {
    event.stopPropagation();
    if (!this.config || !isRecord(event.detail.value)) return;
    const value = event.detail.value;
    const next: AreaHubConfig = { ...this.config };
    let changed = false;
    for (const { name } of this.displayedSchema) {
      if (configValuesEqual(value[name], this.displayedData[name])) continue;
      changed = true;
      const fieldValue = value[name];
      if (name === "icon_state_source") {
        if (fieldValue == null) {
          this.draftSource = undefined;
          delete next.icon_state_source;
          continue;
        }
        if (
          typeof fieldValue !== "string" ||
          !["area_lighting", "entity", "none"].includes(fieldValue)
        )
          continue;
        if (
          fieldValue === "entity" &&
          !next.icon_state_entity?.trim() &&
          !value.icon_state_entity
        ) {
          this.draftSource = "entity";
          continue;
        }
        this.draftSource = undefined;
      }
      if (name === "tap_action" || name === "icon_tap_action") {
        try {
          if (fieldValue !== undefined) validateConfigField(name, fieldValue);
        } catch {
          if (isRecord(fieldValue))
            this.draftActions[name] = fieldValue as TapAction;
          continue;
        }
        delete this.draftActions[name];
      }
      if (
        ["name", "icon", "light_switch_label", "icon_state_entity"].includes(
          name,
        ) &&
        (fieldValue === "" || fieldValue == null)
      ) {
        if (
          name === "icon_state_entity" &&
          (this.draftSource ?? next.icon_state_source) === "entity"
        )
          continue;
        delete next[name];
      } else if (fieldValue === undefined) {
        delete next[name];
      } else {
        // Reuse runtime field validation without letting an unrelated invalid
        // saved value prevent edits to a representable field.
        try {
          validateConfigField(name, fieldValue);
        } catch {
          continue;
        }
        Object.assign(next, { [name]: fieldValue });
      }
      if (
        name === "icon_state_entity" &&
        this.draftSource === "entity" &&
        next.icon_state_entity?.trim()
      ) {
        next.icon_state_source = "entity";
        this.draftSource = undefined;
      }
    }
    if (!configValuesEqual(next, this.config)) this.emitConfig(next);
    else if (changed) this.requestUpdate();
    this.watchLabels();
  }

  private onFeaturesChanged(event: CustomEvent<{ features: unknown[] }>): void {
    event.stopPropagation();
    if (!this.config || !Array.isArray(event.detail.features)) return;
    const features = this.editorFeatures.restore(event.detail.features);
    if (configValuesEqual(features, this.config.features ?? [])) return;
    this.emitConfig({ ...this.config, features });
  }

  private onEditDetail(event: CustomEvent<EditDetail>): void {
    event.stopPropagation();
    const index = event.detail.subElementConfig?.index;
    const feature = this.config?.features?.[index ?? -1];
    if (!this.config || index === undefined || !isRecord(feature)) return;
    let expectedFeatures = JSON.stringify(this.config.features);
    this.dispatchEvent(
      new CustomEvent("edit-sub-element", {
        bubbles: true,
        composed: true,
        detail: {
          config: feature,
          saveConfig: (newFeature: unknown) => {
            if (!this.config) return;
            // Home Assistant detaches/reinitializes the main editor while its
            // nested editor is open. Compare saved semantics, not display identity.
            if (JSON.stringify(this.config.features) !== expectedFeatures)
              return;
            const features = [...(this.config.features ?? [])];
            features[index] = newFeature;
            this.emitConfig({ ...this.config, features });
            expectedFeatures = JSON.stringify(this.config.features);
          },
          context: {
            area_id: this.config.area,
            exclude_entities: this.config.exclude_entities ?? [],
          },
          type: "feature",
        },
      }),
    );
  }

  protected override render() {
    if (!this.config) return nothing;
    const hass = narrowHass(this.hass);
    const eligible = areaEntities(
      hass,
      this.config.area,
      this.config.exclude_entities ?? [],
    );
    const sensorClasses = this.config.sensor_classes ?? [
      "temperature",
      "humidity",
    ];
    const suggestions = sensorClassSuggestions(
      hass,
      this.config.area,
      this.config.exclude_entities ?? [],
      this.numericClasses,
      sensorClasses,
      eligible,
    );
    const alertClasses = this.config.alert_classes ?? [];
    const alertSuggestions = alertClassSuggestions(
      hass,
      this.config.area,
      this.config.exclude_entities ?? [],
      alertClasses,
      eligible,
    );
    const localize =
      isRecord(this.hass) && typeof this.hass.localize === "function"
        ? (this.hass.localize as (key: string) => string)
        : undefined;
    const data = formData(this.config, this.draftSource, this.draftActions);
    const schema = formSchema(
      data,
      new Set([
        ...(this.editorConfig?.invalid ?? []),
        ...(this.editorConfig?.unrepresentable ?? []),
      ]),
      suggestions,
      alertSuggestions,
      this.labels,
      localize,
    );
    this.displayedData = data;
    const schemaKey = JSON.stringify(schema);
    if (schemaKey !== this.displayedSchemaKey) {
      this.displayedSchema = schema;
      this.displayedSchemaKey = schemaKey;
    }
    const features = this.config.features ?? [];
    const issues = features.map((_feature, index) =>
      this.featureDiagnostics.issue(index),
    );
    const projectionKey = JSON.stringify(issues);
    if (
      features !== this.projectedFeatures ||
      projectionKey !== this.editorFeaturesKey
    ) {
      this.editorFeatures = new EditorFeatures(features, issues);
      this.projectedFeatures = features;
      this.editorFeaturesKey = projectionKey;
    }
    return html`
      ${this.editorConfig?.warnings.map((warning) => html`<div class="error" role="alert">${warning}</div>`)}
      <div class="fields">
        <ha-form
          .hass=${this.hass}
          .data=${data}
          .schema=${this.displayedSchema}
          .computeLabel=${computeFormLabel}
          .computeHelper=${computeFormHelper}
          @value-changed=${this.onFormChanged}
        ></ha-form>
      </div>
      ${iconReferenceWarnings(this.config, hass, this.labels ? new Set(this.labels.keys()) : undefined).map((warning) => html`<div class="error" role="alert">${warning}</div>`)}
      ${this.styles.resolve(this.hass).warnings.map((warning) => html`<div class="error" role="alert">${warning}</div>`)}
      ${issues.map((issue, index) =>
        issue
          ? html`<div class="error" role="alert" data-feature-index=${index}>
              ${issue}
            </div>`
          : nothing,
      )}
      ${
        this.editorError
          ? html`<div class="error">${this.editorError}</div>`
          : this.editorReady
            ? html`<hui-card-features-editor
                .hass=${this.hass}
                .context=${{
                  area_id: this.config.area,
                  exclude_entities: this.config.exclude_entities ?? [],
                }}
                .features=${this.editorFeatures.features}
                @features-changed=${this.onFeaturesChanged}
                @edit-detail-element=${this.onEditDetail}
              ></hui-card-features-editor>`
            : html`<div>Loading feature editor…</div>`
      }
    `;
  }
}

if (!customElements.get("area-hub-card-editor")) {
  customElements.define("area-hub-card-editor", AreaHubCardEditor);
}
