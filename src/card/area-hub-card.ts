import { areaEntities } from "./area-entities";
import { css, html, LitElement, nothing } from "lit";
import { keyed } from "lit/directives/keyed.js";
import { repeat } from "lit/directives/repeat.js";
import { version } from "../../package.json";
import { resolveAreaIdentity } from "./area-identity";
import { alertDescription, selectAlert } from "./alert-badge";
import { AreaHubConfig, parseConfig, positionOf, visualRows } from "./config";
import { narrowHass } from "../shared/hass";
import { isRecord } from "../shared/is-record";
import { FeatureDiagnostics } from "./features/feature-diagnostics";
import {
  areaControlsForHost,
  inspectFeatureHost,
} from "./features/ha-feature-host";
import { iconActive } from "./icon-state";
import { watchLabels } from "./label-registry";
import { sensorSummary } from "./sensor-summary";
import { applyStyleVars } from "../shared/style-vars";
import { prepareCardStyleVars } from "./style-schema";

declare global {
  interface Window {
    customCards?: {
      type: string;
      name?: string;
      description?: string;
      preview?: boolean;
      documentationURL?: string;
    }[];
  }
}

export class AreaHubCard extends LitElement {
  static override styles = css`
    ha-card {
      height: 100%;
      box-sizing: border-box;
      background: var(
        --area-hub-card-background,
        var(--ha-card-background, var(--card-background-color, white))
      );
      border-color: var(
        --area-hub-card-border-color,
        var(--ha-card-border-color, var(--divider-color, #e0e0e0))
      );
    }
    .layout {
      /* Match HA's tile container: the row height includes the card border. */
      margin: calc(-1 * var(--ha-card-border-width, 1px));
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 8px 10px;
      padding: 0 10px;
      box-sizing: border-box;
    }
    .layout.has-below-features {
      padding-bottom: 10px;
    }
    .layout.inline.has-features {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .layout.inline > .slot[data-feature-index="0"] {
      align-self: center;
      /* A default 42px feature fits the 56px main row with equal clearance.
         Margins also retain clearance when a taller feature grows the row. */
      margin-block: 7px;
    }
    .main {
      position: relative;
      min-width: 0;
      min-height: var(
        --area-hub-card-main-row-min-height,
        var(--row-height, 56px)
      );
      display: flex;
      align-items: center;
      gap: 10px;
      box-sizing: border-box;
      font-family: var(--ha-font-family-body);
    }
    .body-target {
      position: absolute;
      inset: 0;
      z-index: 0;
    }
    .body-target.actionable,
    .icon-target.actionable {
      cursor: pointer;
    }
    .body-target.actionable:focus-visible,
    .icon-target.actionable:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: -2px;
      border-radius: var(--ha-border-radius-md, 4px);
    }
    .icon-target {
      position: relative;
      z-index: 1;
      --area-hub-resolved-icon-size: var(
        --area-hub-card-icon-size,
        var(--mdc-icon-size, 24px)
      );
      width: var(
        --area-hub-card-icon-container-size,
        var(--tile-icon-size, 36px)
      );
      height: var(
        --area-hub-card-icon-container-size,
        var(--tile-icon-size, 36px)
      );
      flex: none;
      display: grid;
      place-items: center;
      color: var(--state-icon-color);
      background: transparent;
    }
    .icon-target::before {
      content: "";
      position: absolute;
      inset: -6px;
    }
    .icon-target ha-icon {
      --mdc-icon-size: var(--area-hub-resolved-icon-size);
    }
    .alert-badge {
      position: absolute;
      /* Match a 3px inset on the 48px tile icon target around this 36px icon. */
      inset-block-start: -3px;
      inset-inline-end: -3px;
      width: 16px;
      height: 16px;
      display: grid;
      place-items: center;
      line-height: 0;
      box-sizing: border-box;
      border-radius: var(--ha-border-radius-md, 4px);
      background: var(--orange-color, #ff9800);
      color: var(--white-color, #fff);
      pointer-events: none;
    }
    .alert-badge ha-state-icon {
      --mdc-icon-size: 12px;
      --state-icon-color: var(--white-color, #fff);
      width: 12px;
      height: 12px;
      color: var(--white-color, #fff);
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
    .icon-target.active {
      color: var(--area-hub-active-icon-color);
    }
    .icon-target.active.tinted {
      background: color-mix(
        in srgb,
        var(--area-hub-active-icon-color) 20%,
        transparent
      );
      border-radius: var(--ha-border-radius-md, 4px);
    }
    .primary {
      display: block;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(
        --area-hub-card-primary-font-size,
        var(--ha-tile-info-primary-font-size, var(--ha-font-size-m, 14px))
      );
      font-weight: var(
        --area-hub-card-primary-font-weight,
        var(
          --ha-tile-info-primary-font-weight,
          var(--ha-font-weight-medium, 500)
        )
      );
      color: var(
        --area-hub-card-primary-color,
        var(--ha-tile-info-primary-color, var(--primary-text-color))
      );
      line-height: var(--ha-line-height-normal, 1.6);
      letter-spacing: 0.1px;
    }
    .text {
      position: relative;
      z-index: 1;
      pointer-events: none;
      min-width: 0;
      flex: 1;
    }
    .secondary {
      display: block;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(
        --area-hub-card-secondary-font-size,
        var(--ha-tile-info-secondary-font-size, var(--ha-font-size-s, 12px))
      );
      font-weight: var(
        --area-hub-card-secondary-font-weight,
        var(
          --ha-tile-info-secondary-font-weight,
          var(--ha-font-weight-normal, 400)
        )
      );
      color: var(
        --area-hub-card-secondary-color,
        var(--ha-tile-info-secondary-color, var(--primary-text-color))
      );
      line-height: var(--ha-line-height-condensed, 1.2);
      letter-spacing: 0.4px;
    }
    .status {
      min-height: var(
        --area-hub-card-main-row-min-height,
        var(--row-height, 56px)
      );
      box-sizing: border-box;
      display: flex;
      align-items: center;
      padding: 0 10px;
      font-family: var(--ha-font-family-body);
      color: var(--primary-text-color);
    }
    .status.error {
      color: var(--error-color, #db4437);
    }
    .slot {
      min-width: 0;
    }
    .slot.area-controls {
      overflow-x: auto;
      overflow-y: hidden;
    }
    .slot.area-controls hui-card-features {
      min-width: max-content;
    }
    .slot.full {
      grid-column: 1 / -1;
    }
    .feature-error {
      color: var(--error-color, #db4437);
      padding: 8px 0;
    }
  `;

  private config: AreaHubConfig | undefined;
  private _hass: unknown;
  private labelIds: ReadonlySet<string> | undefined;
  private labelConnection: unknown;
  private stopLabels: (() => void) | undefined;
  private featureGeneration = 0;
  private featureLayoutVersion = 0;
  private controlSizingKey = "";
  private observedWidth: number | undefined;
  private resizeObserver: ResizeObserver | undefined;
  private readonly featureDiagnostics = new FeatureDiagnostics(() =>
    this.requestUpdate(),
  );
  private styles = prepareCardStyleVars();
  private appliedStyleVars: ReadonlyMap<string, string> = new Map();

  get hass(): unknown {
    return this._hass;
  }

  set hass(value: unknown) {
    const old = this._hass;
    if (
      (isRecord(old) ? old.themes : undefined) !==
      (isRecord(value) ? value.themes : undefined)
    )
      this.featureLayoutVersion++;
    this._hass = value;
    this.requestUpdate("hass", old);
    this.updateStyleVars();
    this.watchLabels();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.featureLayoutVersion++;
    this.watchFeatureSize();
    this.watchLabels();
    this.featureDiagnostics.setFeatures(this.config?.features ?? []);
    this.featureDiagnostics.connect();
  }

  override disconnectedCallback(): void {
    this.featureGeneration++;
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.featureDiagnostics.disconnect();
    this.stopLabels?.();
    this.stopLabels = undefined;
    this.labelConnection = undefined;
    super.disconnectedCallback();
  }

  private watchFeatureSize(): void {
    const needed = this.config?.features?.some(
      (feature) => isRecord(feature) && feature.type === "area-controls",
    );
    if (!this.isConnected || !needed || typeof ResizeObserver === "undefined") {
      this.resizeObserver?.disconnect();
      this.resizeObserver = undefined;
      return;
    }
    if (this.resizeObserver) return;
    this.observedWidth = undefined;
    this.resizeObserver = new ResizeObserver(([entry]) => {
      if (
        !this.isConnected ||
        !entry ||
        entry.contentRect.width === this.observedWidth
      )
        return;
      this.observedWidth = entry.contentRect.width;
      this.featureLayoutVersion++;
      this.requestUpdate();
    });
    this.resizeObserver.observe(this);
  }

  private watchLabels(): void {
    if (!this.isConnected) return;
    const needed =
      this.config &&
      (this.config.icon_state_source ?? "area_lighting") === "area_lighting" &&
      !!this.config.light_switch_label;
    const connection =
      needed && isRecord(this.hass) ? this.hass.connection : undefined;
    if (connection === this.labelConnection) return;
    this.stopLabels?.();
    this.stopLabels = undefined;
    this.labelConnection = connection;
    this.labelIds = undefined;
    if (!connection) return;
    this.stopLabels = watchLabels(this.hass, (labels) => {
      this.labelIds = labels ? new Set(labels.keys()) : undefined;
      this.requestUpdate();
    });
  }

  static async getConfigElement(): Promise<HTMLElement> {
    await import("./editor/area-hub-card-editor");
    return document.createElement("area-hub-card-editor");
  }

  static getStubConfig(hass: {
    areas?: Record<string, unknown>;
  }): AreaHubConfig {
    return { area: Object.keys(hass.areas ?? {})[0] ?? "" };
  }

  setConfig(value: unknown): void {
    this.featureGeneration++;
    try {
      this.config = parseConfig(value);
    } catch (error) {
      this.config = undefined;
      this.watchFeatureSize();
      this.styles = prepareCardStyleVars();
      this.watchLabels();
      this.featureDiagnostics.setFeatures([]);
      this.updateStyleVars();
      this.requestUpdate();
      throw error;
    }
    this.featureDiagnostics.setFeatures(this.config.features ?? []);
    this.styles = prepareCardStyleVars(this.config.style_vars);
    this.watchFeatureSize();
    this.watchLabels();
    this.updateStyleVars();
    this.requestUpdate();
  }

  private updateStyleVars(): void {
    const next = this.config
      ? this.styles.resolve(this.hass).values
      : new Map<string, string>();
    applyStyleVars(this, this.appliedStyleVars, next);
    this.appliedStyleVars = next;
  }

  protected override updated(): void {
    const generation = ++this.featureGeneration;
    for (const host of this.renderRoot.querySelectorAll<HTMLElement>(
      ".slot hui-card-features",
    )) {
      const index = Number(
        host.closest(".slot")?.getAttribute("data-feature-index"),
      );
      const feature = this.config?.features?.[index];
      void inspectFeatureHost(
        host,
        () => this.isConnected && generation === this.featureGeneration,
        isRecord(feature) && feature.type === "area-controls"
          ? this.controlSizingKey
          : undefined,
      ).then((detail) => {
        if (
          detail &&
          this.isConnected &&
          host.isConnected &&
          generation === this.featureGeneration
        )
          this.featureDiagnostics.reportHostError(index, detail);
      });
    }
  }

  getGridOptions(): {
    columns: number;
    min_columns: number;
    rows: number;
    min_rows: number;
  } {
    const count = this.config?.features?.length ?? 0;
    const columns =
      this.config && positionOf(this.config) === "inline" && count > 0 ? 12 : 6;
    const rows = this.config ? visualRows(this.config) : 1;
    return { columns, min_columns: columns, rows, min_rows: rows };
  }

  getCardSize(): number {
    return this.config ? visualRows(this.config) : 1;
  }

  private activateAction(icon: boolean): void {
    if (!this.config) return;
    const action = icon ? this.config.icon_tap_action : this.config.tap_action;
    if (!action || action.action === "none") return;
    if (
      resolveAreaIdentity(this.config, narrowHass(this.hass)).status !== "ready"
    )
      return;
    // Home Assistant's hass-action handler reads tap_action from the event config.
    const config = icon ? { ...this.config, tap_action: action } : this.config;
    this.dispatchEvent(
      new CustomEvent("hass-action", {
        bubbles: true,
        composed: true,
        detail: { config, action: "tap" },
      }),
    );
  }

  private onActionKeydown(event: KeyboardEvent, icon: boolean): void {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    this.activateAction(icon);
  }

  protected override render() {
    const config = this.config;
    if (!config) return nothing;
    const hass = narrowHass(this.hass);
    const identity = resolveAreaIdentity(config, hass);
    if (identity.status === "pending") {
      return html`<ha-card
        ><div class="status" role="status">Loading area…</div></ha-card
      >`;
    }
    if (identity.status === "missing") {
      return html`<ha-card
        ><div class="status error" role="alert">
          Area "${config.area}" not found
        </div></ha-card
      >`;
    }
    const features = config.features ?? [];
    const inline = positionOf(config) === "inline";
    const bodyActionable =
      !!config.tap_action && config.tap_action.action !== "none";
    const iconActionable =
      !!config.icon_tap_action && config.icon_tap_action.action !== "none";
    const eligible = areaEntities(
      hass,
      config.area,
      config.exclude_entities ?? [],
    );
    // Only controls that can belong to an area affect native button geometry.
    // Locale/theme, width, context, and per-card styles can change that geometry too.
    this.controlSizingKey = config.features?.some(
      (feature) => isRecord(feature) && feature.type === "area-controls",
    )
      ? JSON.stringify([
          config.area,
          config.exclude_entities,
          positionOf(config),
          eligible
            .filter(({ domain }) =>
              ["light", "switch", "fan", "cover"].includes(domain),
            )
            .map(({ entityId, entry, state }) => [entityId, entry, state]),
          [...this.appliedStyleVars],
          hass?.locale,
          this.featureLayoutVersion,
        ])
      : "";
    const secondary = sensorSummary(config, hass, eligible);
    const active = iconActive(config, hass, this.labelIds, eligible);
    const alert = selectAlert(config, hass, eligible);
    const description = alert
      ? alertDescription(config, hass, alert)
      : undefined;
    const color = config.icon_color ?? "primary";
    const activeColor = color.startsWith("#")
      ? color
      : `var(--${color}-color, var(--primary-color))`;
    const context = {
      area_id: config.area,
      exclude_entities: config.exclude_entities ?? [],
    };

    return html`
      <ha-card>
        <div
          class="layout ${inline ? "inline" : "bottom"} ${features.length ? "has-features" : ""} ${features.length > (inline ? 1 : 0) ? "has-below-features" : ""}"
        >
          <div class="main">
            <div
              class="body-target ${bodyActionable ? "actionable" : ""}"
              role=${bodyActionable ? "button" : nothing}
              tabindex=${bodyActionable ? "0" : nothing}
              aria-label=${bodyActionable ? identity.name : nothing}
              @click=${() => this.activateAction(false)}
              @keydown=${(event: KeyboardEvent) => this.onActionKeydown(event, false)}
            ></div>
            <div
              class="icon-target ${iconActionable ? "actionable" : ""} ${active ? "active" : ""} ${config.icon_presentation === "tinted" ? "tinted" : ""}"
              style=${active ? `--area-hub-active-icon-color: ${activeColor}` : nothing}
              role=${iconActionable ? "button" : nothing}
              tabindex=${iconActionable ? "0" : nothing}
              aria-label=${iconActionable ? `${identity.name} icon` : nothing}
              aria-describedby=${iconActionable && alert ? "alert-description" : nothing}
              @click=${() => this.activateAction(true)}
              @keydown=${(event: KeyboardEvent) => this.onActionKeydown(event, true)}
            >
              <ha-icon .icon=${identity.icon} aria-hidden="true"></ha-icon>
              ${
                alert
                  ? html`<span class="alert-badge" aria-hidden="true">
                      <ha-state-icon
                        .hass=${this.hass}
                        .stateObj=${alert.state}
                      ></ha-state-icon>
                    </span>`
                  : nothing
              }
            </div>
            ${
              alert
                ? html`<span
                    id="alert-description"
                    class="sr-only"
                    ?hidden=${iconActionable}
                    >${description}</span
                  >`
                : nothing
            }
            <div class="text">
              <span class="primary" title=${identity.name}
                >${identity.name}</span
              >
              ${secondary ? html`<span class="secondary" title=${secondary}>${secondary}</span>` : nothing}
            </div>
          </div>
          ${repeat(
            features,
            (_feature, index) => index,
            (feature, index) => {
              const issue = this.featureDiagnostics.issue(index);
              return html`
                <div
                  class="slot ${isRecord(feature) && feature.type === "area-controls" ? "area-controls" : ""} ${
                    !inline ||
                    (index > 0 &&
                      index === features.length - 1 &&
                      features.length % 2 === 0)
                      ? "full"
                      : ""
                  }"
                  data-feature-index=${index}
                  @click=${(event: Event) => event.stopPropagation()}
                >
                  ${
                    issue
                      ? html`<div class="feature-error" role="alert">
                          ${issue}
                        </div>`
                      : this.featureDiagnostics.pending(index)
                        ? nothing
                        : keyed(
                            feature,
                            html`<hui-card-features
                              .hass=${this.hass}
                              .context=${context}
                              .features=${[areaControlsForHost(feature as Record<string, unknown>)]}
                              .position=${positionOf(config)}
                            ></hui-card-features>`,
                          )
                  }
                </div>
              `;
            },
          )}
        </div>
      </ha-card>
    `;
  }
}

if (!customElements.get("area-hub-card")) {
  customElements.define("area-hub-card", AreaHubCard);
  console.info(
    `%cAREA-HUB-CARD%c v${version}`,
    "background: #0f766e; color: #fff; font-weight: 600; padding: 2px 6px; border-radius: 4px;",
    "",
  );
}

const customCards = (window.customCards ??= []);
if (!customCards.some((card) => card.type === "area-hub-card")) {
  customCards.push({
    type: "area-hub-card",
    name: "Area Hub Card",
    description: "Area navigation, status, and controls.",
    preview: true,
    documentationURL: "https://github.com/bdclark/area-hub-card#readme",
  });
}
