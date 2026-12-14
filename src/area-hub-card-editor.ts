import { css, html, LitElement, nothing } from "lit";
import {
  AreaHubConfig,
  IconStateSource,
  parseConfig,
  positionOf,
  TapAction,
} from "./config";
import { ensureFeatureEditor } from "./ha-feature-host";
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
    label {
      display: grid;
      gap: 8px;
    }
    label[hidden] {
      display: none;
    }
    input,
    select {
      width: 100%;
      box-sizing: border-box;
      padding: 10px;
      border: 1px solid var(--divider-color);
      border-radius: 4px;
      color: var(--primary-text-color);
      background: var(--card-background-color);
    }
    .error {
      color: var(--error-color, #db4437);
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
    void ensureFeatureEditor()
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
    this.editorConfig = readEditorConfig(value);
    this.config = this.editorConfig.controls;
    this.resolveCustomFeatures();
    this.draftSource = undefined;
    this.draftActions = {};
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

  protected override updated(): void {
    // Invalid values have a YAML repair path; do not feed them into HA selectors
    // that may throw or emit a default value merely from being initialized.
    for (const label of this.shadowRoot?.querySelectorAll<HTMLElement>(
      "label[data-field]",
    ) ?? []) {
      const invalid =
        this.editorConfig?.invalid.has(label.dataset.field ?? "") ?? false;
      label.hidden = invalid;
    }
  }

  private onAreaChanged(event: CustomEvent<{ value: unknown }>): void {
    if (!this.config || typeof event.detail.value !== "string") return;
    if (event.detail.value === this.config.area) return;
    this.emitConfig({ ...this.config, area: event.detail.value });
  }

  private onPositionChanged(event: Event): void {
    if (!this.config) return;
    const value = (event.target as HTMLSelectElement).value;
    if (value !== "bottom" && value !== "inline") return;
    if (value === positionOf(this.config)) return;
    this.emitConfig({ ...this.config, features_position: value });
  }

  private onNameChanged(event: Event): void {
    if (!this.config) return;
    const value = (event.target as HTMLInputElement).value;
    if (value === (this.config.name ?? "")) return;
    const config = { ...this.config };
    if (value) config.name = value;
    else delete config.name;
    this.emitConfig(config);
  }

  private onIconChanged(event: CustomEvent<{ value: unknown }>): void {
    if (!this.config) return;
    event.stopPropagation();
    const value = event.detail.value;
    if (value !== null && value !== undefined && typeof value !== "string")
      return;
    if ((value ?? "") === (this.config.icon ?? "")) return;
    const config = { ...this.config };
    if (typeof value === "string" && value) config.icon = value;
    else delete config.icon;
    this.emitConfig(config);
  }

  private onSensorClassesChanged(event: CustomEvent<{ value: unknown }>): void {
    event.stopPropagation();
    if (
      !this.config ||
      !Array.isArray(event.detail.value) ||
      !event.detail.value.every((item) => typeof item === "string")
    )
      return;
    const value = event.detail.value as string[];
    const previous = this.config.sensor_classes ?? ["temperature", "humidity"];
    if (
      value.length === previous.length &&
      value.every((item, index) => item === previous[index])
    )
      return;
    this.emitConfig({ ...this.config, sensor_classes: value });
  }

  private onAlertClassesChanged(event: CustomEvent<{ value: unknown }>): void {
    event.stopPropagation();
    if (
      !this.config ||
      !Array.isArray(event.detail.value) ||
      !event.detail.value.every((item) => typeof item === "string")
    )
      return;
    const value = event.detail.value as string[];
    const previous = this.config.alert_classes ?? [];
    if (
      value.length === previous.length &&
      value.every((item, index) => item === previous[index])
    )
      return;
    this.emitConfig({ ...this.config, alert_classes: value });
  }

  private onExclusionsChanged(event: CustomEvent<{ value: unknown }>): void {
    event.stopPropagation();
    if (
      !this.config ||
      !Array.isArray(event.detail.value) ||
      !event.detail.value.every((item) => typeof item === "string")
    )
      return;
    const value = event.detail.value as string[];
    const previous = this.config.exclude_entities ?? [];
    if (
      value.length === previous.length &&
      value.every((item, index) => item === previous[index])
    )
      return;
    const config = { ...this.config };
    if (value.length) config.exclude_entities = value;
    else if ("exclude_entities" in config) config.exclude_entities = [];
    this.emitConfig(config);
  }

  private onStateSourceChanged(event: Event): void {
    if (!this.config) return;
    const value = (event.target as HTMLSelectElement).value;
    if (value !== "area_lighting" && value !== "entity" && value !== "none")
      return;
    if (
      value ===
      (this.draftSource ?? this.config.icon_state_source ?? "area_lighting")
    )
      return;
    if (value === "entity" && !this.config.icon_state_entity?.trim()) {
      this.draftSource = "entity";
      this.requestUpdate();
      return;
    }
    this.draftSource = undefined;
    this.emitConfig({ ...this.config, icon_state_source: value });
  }

  private onStateEntityChanged(event: CustomEvent<{ value: unknown }>): void {
    event.stopPropagation();
    if (!this.config) return;
    const value = event.detail.value;
    if (value !== null && value !== undefined && typeof value !== "string")
      return;
    if (value === this.config.icon_state_entity) return;
    if (!value || !value.trim()) {
      if ((this.draftSource ?? this.config.icon_state_source) === "entity")
        return;
      const config = { ...this.config };
      delete config.icon_state_entity;
      this.emitConfig(config);
      return;
    }
    const source = this.draftSource ?? this.config.icon_state_source;
    this.draftSource = undefined;
    this.emitConfig({
      ...this.config,
      icon_state_entity: value,
      ...(source === "entity" ? { icon_state_source: "entity" } : {}),
    });
  }

  private onSwitchLabelChanged(event: Event): void {
    if (!this.config) return;
    const value = (event.target as HTMLSelectElement).value;
    if (value === (this.config.light_switch_label ?? "")) return;
    const config = { ...this.config };
    if (value) config.light_switch_label = value;
    else delete config.light_switch_label;
    this.emitConfig(config);
  }

  private onIconColorChanged(event: CustomEvent<{ value: unknown }>): void {
    event.stopPropagation();
    if (!this.config || typeof event.detail.value !== "string") return;
    const value = event.detail.value;
    if (value === (this.config.icon_color ?? "primary")) return;
    this.emitConfig({ ...this.config, icon_color: value });
  }

  private onIconPresentationChanged(event: Event): void {
    if (!this.config) return;
    const value = (event.target as HTMLSelectElement).value;
    if (value !== "plain" && value !== "tinted") return;
    if (value === (this.config.icon_presentation ?? "plain")) return;
    this.emitConfig({ ...this.config, icon_presentation: value });
  }

  private onActionChanged(
    event: CustomEvent<{ value: unknown }>,
    field: "tap_action" | "icon_tap_action",
  ): void {
    event.stopPropagation();
    if (!this.config) return;
    const value = event.detail.value;
    if (value !== undefined && !isRecord(value)) return;
    const config = { ...this.config };
    if (value === undefined) delete config[field];
    else config[field] = value as TapAction;
    if (JSON.stringify(config[field]) === JSON.stringify(this.config[field]))
      return;
    try {
      parseConfig({
        area: "editor-validation",
        ...(field in config ? { [field]: config[field] } : {}),
      });
    } catch {
      if (value !== undefined) {
        this.draftActions[field] = value as TapAction;
        this.requestUpdate();
      }
      return;
    }
    delete this.draftActions[field];
    this.emitConfig(config);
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
    return html`
      ${this.editorConfig?.warnings.map((warning) => html`<div class="error" role="alert">${warning}</div>`)}
      <div class="fields">
        <label data-field="area">
          Area
          <ha-selector
            .hass=${this.hass}
            .selector=${{ area: {} }}
            .value=${this.config.area}
            @value-changed=${this.onAreaChanged}
          ></ha-selector>
        </label>
        <label data-field="name">
          Name
          <input
            type="text"
            aria-label="Name"
            .value=${this.config.name ?? ""}
            @change=${this.onNameChanged}
          />
        </label>
        <label data-field="icon">
          Icon
          <ha-selector
            .hass=${this.hass}
            .selector=${{ icon: {} }}
            .value=${this.config.icon ?? ""}
            @value-changed=${this.onIconChanged}
          ></ha-selector>
        </label>
        <label data-field="sensor_classes">
          Sensor classes
          <ha-selector
            .hass=${this.hass}
            .selector=${{
              select: {
                reorder: true,
                multiple: true,
                custom_value: true,
                options: suggestions.map((value) => ({
                  value,
                  label:
                    localize?.(
                      `component.sensor.entity_component.${value}.name`,
                    ) || value,
                })),
              },
            }}
            .value=${sensorClasses}
            @value-changed=${this.onSensorClassesChanged}
          ></ha-selector>
        </label>
        <label data-field="alert_classes">
          Alert classes
          <ha-selector
            .hass=${this.hass}
            .selector=${{
              select: {
                reorder: true,
                multiple: true,
                custom_value: true,
                options: alertSuggestions.map((value) => ({
                  value,
                  label:
                    localize?.(
                      `component.binary_sensor.entity_component.${value}.name`,
                    ) || value,
                })),
              },
            }}
            .value=${alertClasses}
            @value-changed=${this.onAlertClassesChanged}
          ></ha-selector>
        </label>
        <label data-field="exclude_entities">
          Exclude entities from area scans
          <ha-selector
            .hass=${this.hass}
            .selector=${{ entity: { multiple: true } }}
            .value=${this.config.exclude_entities ?? []}
            @value-changed=${this.onExclusionsChanged}
          ></ha-selector>
        </label>
        <label data-field="icon_state_source">
          Icon state source
          <select
            aria-label="Icon state source"
            .value=${this.draftSource ?? this.config.icon_state_source ?? "area_lighting"}
            @change=${this.onStateSourceChanged}
          >
            <option value="area_lighting">Area lighting</option>
            <option value="entity">Selected state entity</option>
            <option value="none">None</option>
          </select>
        </label>
        ${
          (this.draftSource ??
            this.config.icon_state_source ??
            "area_lighting") === "entity"
            ? html`<label data-field="icon_state_entity">
                Icon state entity
                <ha-selector
                  .hass=${this.hass}
                  .selector=${{ entity: {} }}
                  .value=${this.config.icon_state_entity ?? ""}
                  @value-changed=${this.onStateEntityChanged}
                ></ha-selector>
                <span>Only an on state activates the icon.</span>
              </label>`
            : nothing
        }
        ${
          (this.draftSource ??
            this.config.icon_state_source ??
            "area_lighting") === "area_lighting"
            ? html`<label data-field="light_switch_label">
                Switch label (optional)
                <select
                  aria-label="Switch label"
                  @change=${this.onSwitchLabelChanged}
                >
                  <option value="" ?selected=${!this.config.light_switch_label}>
                    No switch label
                  </option>
                  ${
                    this.config.light_switch_label &&
                    !this.labels?.has(this.config.light_switch_label)
                      ? html`<option
                          value=${this.config.light_switch_label}
                          selected
                        >
                          ${this.config.light_switch_label}${
                            this.labels ? " (missing)" : ""
                          }
                        </option>`
                      : nothing
                  }
                  ${[...(this.labels ?? [])]
                    .sort((a, b) => a[1].localeCompare(b[1]))
                    .map(
                      ([id, name]) =>
                        html`<option
                          value=${id}
                          ?selected=${this.config?.light_switch_label === id}
                        >
                          ${name}
                        </option>`,
                    )}
                </select>
              </label>`
            : nothing
        }
        ${iconReferenceWarnings(
          this.config,
          this.hass,
          this.labels ? new Set(this.labels.keys()) : undefined,
        ).map(
          (warning) => html`<div class="error" role="alert">${warning}</div>`,
        )}
        ${resolveStyleVars(this.config, this.hass).warnings.map(
          (warning) => html`<div class="error" role="alert">${warning}</div>`,
        )}
        <label data-field="icon_color">
          Active icon color
          <ha-selector
            .hass=${this.hass}
            .selector=${{ ui_color: { default_color: "primary", include_state: false, include_none: false } }}
            .value=${this.config.icon_color ?? "primary"}
            @value-changed=${this.onIconColorChanged}
          ></ha-selector>
        </label>
        <label data-field="icon_presentation">
          Icon presentation
          <select
            aria-label="Icon presentation"
            .value=${this.config.icon_presentation ?? "plain"}
            @change=${this.onIconPresentationChanged}
          >
            <option value="plain">Plain</option>
            <option value="tinted">Tinted</option>
          </select>
        </label>
        <label data-field="tap_action">
          Card tap action
          <ha-selector
            .hass=${this.hass}
            .selector=${{ ui_action: { default_action: "none", actions: ["none", "navigate", "url", "perform-action"] } }}
            .value=${this.draftActions.tap_action ?? this.config.tap_action}
            @value-changed=${(event: CustomEvent<{ value: unknown }>) => this.onActionChanged(event, "tap_action")}
          ></ha-selector>
        </label>
        <label data-field="icon_tap_action">
          Icon tap action
          <ha-selector
            .hass=${this.hass}
            .selector=${{ ui_action: { default_action: "none", actions: ["none", "navigate", "url", "perform-action"] } }}
            .value=${this.draftActions.icon_tap_action ?? this.config.icon_tap_action}
            @value-changed=${(event: CustomEvent<{ value: unknown }>) => this.onActionChanged(event, "icon_tap_action")}
          ></ha-selector>
        </label>
        <label data-field="features_position">
          Features position
          <select
            .value=${positionOf(this.config)}
            @change=${this.onPositionChanged}
          >
            <option value="bottom">Bottom</option>
            <option value="inline">Inline</option>
          </select>
        </label>
      </div>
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
