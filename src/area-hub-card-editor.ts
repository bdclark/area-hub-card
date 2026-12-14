import { css, html, LitElement, nothing } from "lit";
import { AreaHubConfig, parseConfig, positionOf } from "./config";
import { ensureFeatureEditor } from "./ha-feature-host";
import { sensorClassSuggestions } from "./area-entities";
import { isRecord } from "./config";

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
  private _hass: unknown;
  private editorReady = false;
  private editorError?: string;
  private numericClasses?: string[];
  private numericClassesRequested = false;

  get hass(): unknown {
    return this._hass;
  }

  set hass(value: unknown) {
    const old = this._hass;
    this._hass = value;
    this.requestUpdate("hass", old);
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

  setConfig(value: unknown): void {
    this.config = parseConfig(value);
    this.requestUpdate();
  }

  private emitConfig(config: AreaHubConfig): void {
    this.config = config;
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        bubbles: true,
        composed: true,
        detail: { config },
      }),
    );
    this.requestUpdate();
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
    const localize =
      isRecord(this.hass) && typeof this.hass.localize === "function"
        ? (this.hass.localize as (key: string) => string)
        : undefined;
    return html`
      <div class="fields">
        <label>
          Area
          <ha-selector
            .hass=${this.hass}
            .selector=${{ area: {} }}
            .value=${this.config.area}
            @value-changed=${this.onAreaChanged}
          ></ha-selector>
        </label>
        <label>
          Name
          <input
            type="text"
            aria-label="Name"
            .value=${this.config.name ?? ""}
            @change=${this.onNameChanged}
          />
        </label>
        <label>
          Icon
          <ha-selector
            .hass=${this.hass}
            .selector=${{ icon: {} }}
            .value=${this.config.icon ?? ""}
            @value-changed=${this.onIconChanged}
          ></ha-selector>
        </label>
        <label>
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
        <label>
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
