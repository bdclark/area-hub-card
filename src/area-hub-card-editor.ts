import { css, html, LitElement, nothing } from "lit";
import {
  AreaHubConfig,
  IconStateSource,
  parseConfig,
  TapAction,
} from "./config";
import { ensureCardForm, ensureFeatureEditor } from "./ha-feature-host";
import { customFeatureTag, featureIssue } from "./feature-resolution";
import {
  EditorConfig,
  mergeEditorChange,
  readEditorConfig,
} from "./editor-config";
import { alertClassSuggestions } from "./alert-badge";
import { sensorClassSuggestions } from "./area-entities";
import { isRecord } from "./config";
import { iconReferenceWarnings } from "./icon-state";
import { watchLabels } from "./label-registry";
import { resolveStyleVars } from "./style-vars";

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
  private featureGeneration = 0;
  private featureResolutionKey: string | undefined;
  private featureTimers: ReturnType<typeof setTimeout>[] = [];
  private missingCustom = new Set<number>();
  private _hass: unknown;
  private editorReady = false;
  private editorError?: string;
  private numericClasses?: string[];
  private numericClassesRequested = false;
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
    if (
      this.numericClassesRequested ||
      !isRecord(value) ||
      typeof value.callWS !== "function"
    )
      return;
    this.numericClassesRequested = true;
    void Promise.resolve(
      value.callWS({ type: "sensor/numeric_device_classes" }),
    )
      .then((response: unknown) => {
        this.numericClasses =
          isRecord(response) && Array.isArray(response.numeric_device_classes)
            ? response.numeric_device_classes.filter(
                (item): item is string => typeof item === "string",
              )
            : [];
        this.requestUpdate();
      })
      .catch(() => {
        this.numericClasses = [];
        this.requestUpdate();
      });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.resolveCustomFeatures();
    this.watchLabels();
    void Promise.all([ensureFeatureEditor(), ensureCardForm()])
      .then(() => {
        this.editorReady = true;
        this.requestUpdate();
      })
      .catch((error: unknown) => {
        this.editorError = String(error);
        this.requestUpdate();
      });
  }

  override disconnectedCallback(): void {
    this.clearCustomFeatures();
    this.stopLabels?.();
    this.stopLabels = undefined;
    this.labelConnection = undefined;
    super.disconnectedCallback();
  }

  private watchLabels(): void {
    if (!this.isConnected || !isRecord(this.hass)) return;
    const connection = this.hass.connection;
    if (!connection || connection === this.labelConnection) return;
    this.stopLabels?.();
    this.labelConnection = connection;
    this.labels = undefined;
    this.stopLabels = watchLabels(this.hass, (labels) => {
      this.labels = labels;
      this.requestUpdate();
    });
  }

  setConfig(value: unknown): void {
    const echoed =
      JSON.stringify(value) === JSON.stringify(this.editorConfig?.saved);
    this.editorConfig = readEditorConfig(value);
    this.config = this.editorConfig.controls;
    this.resolveCustomFeatures();
    if (!echoed) {
      this.draftSource = undefined;
      this.draftActions = {};
    }
    this.requestUpdate();
  }

  private emitConfig(config: AreaHubConfig): void {
    if (!this.config || !this.editorConfig) return;
    const saved = mergeEditorChange(
      this.editorConfig.saved,
      this.config,
      config,
    );
    this.editorConfig = readEditorConfig(saved);
    this.config = this.editorConfig.controls;
    this.resolveCustomFeatures();
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        bubbles: true,
        composed: true,
        detail: { config: saved },
      }),
    );
    this.requestUpdate();
  }

  private clearCustomFeatures(): void {
    this.featureResolutionKey = undefined;
    this.featureGeneration++;
    this.featureTimers.forEach(clearTimeout);
    this.featureTimers = [];
    this.missingCustom.clear();
  }

  private resolveCustomFeatures(): void {
    const key = JSON.stringify(
      (this.config?.features ?? []).map(
        (feature, index) =>
          featureIssue(feature, index) ?? customFeatureTag(feature) ?? null,
      ),
    );
    if (this.featureResolutionKey === key) return;
    this.clearCustomFeatures();
    if (!this.isConnected) return;
    this.featureResolutionKey = key;
    const generation = this.featureGeneration;
    for (const [index, feature] of (this.config?.features ?? []).entries()) {
      if (featureIssue(feature, index)) continue;
      const tag = customFeatureTag(feature);
      if (!tag || customElements.get(tag)) continue;
      this.featureTimers.push(
        setTimeout(() => {
          if (generation !== this.featureGeneration || customElements.get(tag))
            return;
          this.missingCustom.add(index);
          this.requestUpdate();
        }, 2000),
      );
      void customElements.whenDefined(tag).then(() => {
        if (generation !== this.featureGeneration) return;
        this.missingCustom.delete(index);
        this.requestUpdate();
      });
    }
  }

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
      if (
        JSON.stringify(value[name]) === JSON.stringify(this.displayedData[name])
      )
        continue;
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
          parseConfig({
            area: "editor-validation",
            ...(fieldValue === undefined ? {} : { [name]: fieldValue }),
          });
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
          parseConfig({
            area: "editor-validation",
            ...(name === "icon_state_source"
              ? { icon_state_entity: "editor.placeholder" }
              : {}),
            [name]: fieldValue,
          });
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
    if (JSON.stringify(next) !== JSON.stringify(this.config))
      this.emitConfig(next);
    else if (changed) this.requestUpdate();
  }

  private onFeaturesChanged(event: CustomEvent<{ features: unknown[] }>): void {
    event.stopPropagation();
    if (!this.config || !Array.isArray(event.detail.features)) return;
    const config: AreaHubConfig = {
      ...this.config,
      features: event.detail.features,
    };
    if (event.detail.features.length === 0) delete config.features;
    this.emitConfig(config);
  }

  private onEditDetail(event: CustomEvent<EditDetail>): void {
    event.stopPropagation();
    const index = event.detail.subElementConfig?.index;
    const feature = this.config?.features?.[index ?? -1];
    if (!this.config || index === undefined || feature === undefined) return;
    this.dispatchEvent(
      new CustomEvent("edit-sub-element", {
        bubbles: true,
        composed: true,
        detail: {
          config: feature,
          saveConfig: (newFeature: unknown) => {
            if (!this.config) return;
            const features = [...(this.config.features ?? [])];
            features[index] = newFeature;
            this.emitConfig({ ...this.config, features });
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
    const sensorClasses = this.config.sensor_classes ?? [
      "temperature",
      "humidity",
    ];
    const suggestions = sensorClassSuggestions(
      this.hass,
      this.config.area,
      this.config.exclude_entities ?? [],
      this.numericClasses,
      sensorClasses,
    );
    const alertClasses = this.config.alert_classes ?? [];
    const alertSuggestions = alertClassSuggestions(
      this.hass,
      this.config.area,
      this.config.exclude_entities ?? [],
      alertClasses,
    );
    const localize =
      isRecord(this.hass) && typeof this.hass.localize === "function"
        ? (this.hass.localize as (key: string) => string)
        : undefined;
    const data = formData(this.config, this.draftSource, this.draftActions);
    const schema = formSchema(
      data,
      this.editorConfig?.invalid ?? new Set(),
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
      ${iconReferenceWarnings(this.config, this.hass, this.labels ? new Set(this.labels.keys()) : undefined).map((warning) => html`<div class="error" role="alert">${warning}</div>`)}
      ${resolveStyleVars(this.config, this.hass).warnings.map((warning) => html`<div class="error" role="alert">${warning}</div>`)}
      ${(this.config.features ?? []).map((feature, index) => {
        const issue = featureIssue(feature, index);
        const warning =
          issue ??
          (this.missingCustom.has(index)
            ? `features[${index}].type: custom feature is not registered. Load its dashboard resource or correct the type in YAML.`
            : undefined);
        return warning
          ? html`<div class="error" role="alert">${warning}</div>`
          : nothing;
      })}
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
                .features=${this.config.features ?? []}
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
