import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import { configValuesEqual } from "../editor-config";
import { ensureCardForm } from "../ha-feature-host";
import { isRecord } from "../is-record";
import {
  type FeatureObject,
  type FeatureReport,
  type ItemReport,
  type OpenItem,
  appendItem,
  applyEntityChange,
  applyTypeChange,
  applyFeatureChange,
  conditionSummary,
  entityFormState,
  featureFormData,
  featureControls,
  featureItems,
  moveItem,
  notShownReason,
  openItemAt,
  partitionProblems,
  reconcileOpenItem,
  removeItem,
  replaceItem,
  reportFeature,
  shownEntityControls,
  summarize,
  type ItemType,
} from "./editor-model";
import { parseStatusConfig } from "./config";
import { type PreviewKey, previewTemplateFields } from "./template-preview";
import {
  applyTemplateChange,
  shownTemplateControls,
  templateFormState,
} from "./template-editor-model";
import { type Problem, formatProblem } from "./problems";
import { editorTag } from "./registration";

interface FormSchemaItem {
  name: string;
  required?: boolean;
  selector: Record<string, unknown>;
  context?: Record<string, string>;
}

const labels: Readonly<Record<string, string>> = {
  type: "Type",
  alignment: "Alignment",
  item_height: "Item height",
  entity: "Entity",
  state_content: "Show state as text",
  active_states: "Active states",
  icon: "Icon",
  name: "Name",
  hide_when_inactive: "Hide when inactive",
  tap_action: "Tap action",
};

const typeSchema: FormSchemaItem[] = [
  {
    name: "type",
    // Required, so the selector offers no clear control: an item always has a type.
    required: true,
    selector: {
      select: {
        mode: "dropdown",
        options: [
          { value: "entity", label: "Entity" },
          { value: "template", label: "Template" },
        ],
      },
    },
  },
];

const alignmentSchema: FormSchemaItem = {
  name: "alignment",
  selector: {
    select: {
      mode: "dropdown",
      options: [
        { value: "start", label: "Start" },
        { value: "end", label: "End" },
      ],
    },
  },
};

const itemHeightSchema: FormSchemaItem = {
  name: "item_height",
  selector: {
    number: { min: 1, step: "any", mode: "box", unit_of_measurement: "px" },
  },
};

const tapActions = ["none", "more-info", "navigate", "url"];

/**
 * The visual editor of the status feature. It renders and coordinates; the
 * rules for lists, clearing, and the open item live in `editor-model.ts`.
 * Home Assistant shows this element in the host card's feature sub-page and
 * listens for `config-changed`.
 */
export class AreaHubStatusEditor extends LitElement {
  static override styles = css`
    :host {
      display: block;
    }
    .stack {
      display: grid;
      gap: 16px;
    }
    .pair {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    button {
      font: inherit;
      color: inherit;
      cursor: pointer;
    }
    .text-button {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 12px;
      border: 1px solid var(--divider-color);
      border-radius: 8px;
      background: none;
    }
    .item-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 8px;
      border: 1px solid var(--divider-color);
      border-radius: 8px;
      cursor: pointer;
    }
    .item-list {
      display: grid;
      gap: 8px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .preview {
      position: relative;
      flex: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: color-mix(in srgb, var(--primary-text-color) 8%, transparent);
      color: var(--state-icon-color, var(--secondary-text-color));
      --mdc-icon-size: 20px;
    }
    .preview.active {
      background: color-mix(
        in srgb,
        var(--preview-color, var(--primary-color)) 20%,
        transparent
      );
      color: var(--preview-color, var(--primary-color));
    }
    .preview.plain {
      color: var(--preview-color, var(--state-icon-color));
    }
    .marker {
      position: absolute;
      inset-block-start: 1px;
      inset-inline-end: 4px;
      font-size: 10px;
      font-weight: 700;
      color: var(--primary-text-color);
    }
    .grow {
      flex: 1;
      min-width: 0;
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .summary {
      color: var(--secondary-text-color);
      font-size: var(--ha-font-size-s, 12px);
    }
    .summary.not-shown {
      color: var(--error-color);
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: var(--ha-font-size-s, 12px);
      color: var(--warning-color, #f57c00);
      white-space: nowrap;
    }
    .error-icon {
      color: var(--error-color);
      --mdc-icon-size: 20px;
    }
    .icon-button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 36px;
      height: 36px;
      padding: 0;
      border: none;
      border-radius: 50%;
      background: none;
      --mdc-icon-size: 20px;
    }
    .icon-button[aria-disabled="true"] {
      opacity: 0.35;
      cursor: default;
    }
    .back {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 4px 8px 4px 0;
      border: none;
      background: none;
      font-size: var(--ha-font-size-l, 16px);
      font-weight: 500;
    }
    .diagnostic {
      padding: 8px 12px;
      border-inline-start: 4px solid var(--error-color);
      color: var(--error-color);
    }
    .warning,
    .hint {
      margin-top: 4px;
      font-size: var(--ha-font-size-s, 12px);
    }
    .warning {
      color: var(--warning-color, #f57c00);
    }
    .hint {
      color: var(--secondary-text-color);
    }
    .yaml {
      display: grid;
      gap: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--divider-color);
    }
    .yaml h3 {
      margin: 0;
      font-size: var(--ha-font-size-m, 14px);
      font-weight: 500;
    }
    .yaml p {
      margin: 0;
      color: var(--secondary-text-color);
    }
    .empty {
      color: var(--secondary-text-color);
    }
    .template-preview,
    .note {
      margin: 4px 0 0;
      color: var(--secondary-text-color);
      font-size: var(--ha-font-size-s, 12px);
    }
    .template-preview {
      font-family: var(--ha-font-family-code, monospace);
    }
    .note a {
      color: var(--primary-color);
    }
    .load-error {
      color: var(--error-color);
    }
  `;

  private feature: FeatureObject | undefined;
  private configError: string | undefined;
  private open: OpenItem | undefined;
  private _hass: unknown;
  private _context: unknown;
  private ready = false;
  private loadError: string | undefined;
  private loadGeneration = 0;
  /** What the open item's controls showed on the last render. */
  private shown: {
    data: Record<string, unknown>;
    controls: ReadonlySet<string>;
  } = { data: {}, controls: new Set() };
  private featureShown: FeatureObject = {};

  get hass(): unknown {
    return this._hass;
  }

  set hass(value: unknown) {
    const old = this._hass;
    this._hass = value;
    this.requestUpdate("hass", old);
  }

  /** Home Assistant sets the host's `{ area_id, exclude_entities }` here. */
  get context(): unknown {
    return this._context;
  }

  set context(value: unknown) {
    const old = this._context;
    this._context = value;
    this.requestUpdate("context", old);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const generation = ++this.loadGeneration;
    this.loadError = undefined;
    // `ha-form` may not be defined yet on a freshly loaded dashboard.
    void ensureCardForm()
      .then(() => {
        if (!this.isConnected || generation !== this.loadGeneration) return;
        this.ready = true;
        this.requestUpdate();
      })
      .catch((error: unknown) => {
        if (!this.isConnected || generation !== this.loadGeneration) return;
        this.loadError = String(error);
        this.requestUpdate();
      });
  }

  override disconnectedCallback(): void {
    this.loadGeneration++;
    super.disconnectedCallback();
  }

  /**
   * Receive the feature from Home Assistant: first load, the editor's own echo,
   * or a change made elsewhere such as the YAML toggle.
   */
  setConfig(value: unknown): void {
    if (!isRecord(value)) {
      this.feature = undefined;
      this.configError = "The status feature configuration must be an object";
      this.open = undefined;
      this.requestUpdate();
      return;
    }
    // Our own echo changes nothing: the open item already holds its new state.
    const echoed =
      this.feature !== undefined && configValuesEqual(value, this.feature);
    this.feature = value;
    try {
      parseStatusConfig(value);
      this.configError = undefined;
    } catch (error) {
      this.configError = error instanceof Error ? error.message : String(error);
    }
    if (!echoed) this.open = reconcileOpenItem(this.open, featureItems(value));
    this.requestUpdate();
  }

  private commit(next: FeatureObject, open?: OpenItem): void {
    this.feature = next;
    this.open = open;
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        bubbles: true,
        composed: true,
        detail: { config: next },
      }),
    );
    this.requestUpdate();
  }

  /** Re-snapshot the open item after the editor itself changed it. */
  private commitOpen(next: FeatureObject): void {
    this.commit(
      next,
      this.open ? openItemAt(featureItems(next), this.open.index) : undefined,
    );
  }

  private add(type: ItemType): void {
    if (!this.feature) return;
    const { feature, index } = appendItem(this.feature, type);
    this.commit(feature, openItemAt(featureItems(feature), index));
  }

  private move(index: number, direction: -1 | 1): void {
    const next = this.feature && moveItem(this.feature, index, direction);
    if (next) this.commit(next);
  }

  private removeAt(index: number): void {
    const next = this.feature && removeItem(this.feature, index);
    if (next) this.commit(next);
  }

  private changeType(index: number, type: unknown): void {
    const current = this.feature;
    const latest = current && featureItems(current)[index];
    if (!current || !isRecord(latest)) return;
    const next = applyTypeChange(latest, type);
    if (next) this.commitOpen(replaceItem(current, index, next));
  }

  private openIndex(index: number): void {
    if (!this.feature) return;
    this.open = openItemAt(featureItems(this.feature), index);
    this.requestUpdate();
  }

  private close(): void {
    this.open = undefined;
    this.requestUpdate();
  }

  // ---- Rendering --------------------------------------------------------

  protected override render() {
    if (this.loadError)
      return html`<div class="load-error">${this.loadError}</div>`;
    if (!this.ready) return html`<div>Loading editor…</div>`;
    if (!this.feature || this.configError)
      return html`<div class="diagnostic">
        ${this.configError ?? "No configuration"}. Correct the feature in YAML;
        its configuration is kept as it is.
      </div>`;
    const report = reportFeature(this.feature, this._hass);
    const open = this.open;
    const item = open ? report.items[open.index] : undefined;
    return open && item
      ? this.renderItemView(this.feature, item, open.index)
      : this.renderList(this.feature, report);
  }

  private renderField(
    schema: FormSchemaItem,
    data: Record<string, unknown>,
    onChange: (value: Record<string, unknown>) => void,
    options: {
      label?: string;
      helper?: string;
      disabled?: boolean;
    } = {},
  ): TemplateResult {
    return html`<ha-form
      .hass=${this._hass}
      .data=${data}
      .schema=${[schema]}
      .disabled=${options.disabled ?? false}
      .computeLabel=${() => options.label ?? labels[schema.name] ?? schema.name}
      .computeHelper=${() => options.helper}
      @value-changed=${(event: CustomEvent<{ value: unknown }>) => {
        event.stopPropagation();
        if (isRecord(event.detail.value)) onChange(event.detail.value);
      }}
    ></ha-form>`;
  }

  /** Warnings sit directly under the control they describe, as plain text. */
  private renderProblems(problems: readonly Problem[] | undefined) {
    return (problems ?? []).map(
      (problem) =>
        html`<div class=${problem.level === "hint" ? "hint" : "warning"}>
          ${problem.message}
        </div>`,
    );
  }

  private renderYaml(
    summary: string | undefined,
    problems: readonly Problem[],
    note: string,
  ) {
    return html`<section class="yaml" aria-label="YAML settings">
      <h3>YAML settings</h3>
      ${summary ? html`<p>${summary}</p>` : nothing}
      <p>${note}</p>
      ${problems.map(
        (problem) =>
          html`<div class=${problem.level === "hint" ? "hint" : "warning"}>
            ${formatProblem(problem)}
          </div>`,
      )}
    </section>`;
  }

  // ---- List view --------------------------------------------------------

  private renderList(feature: FeatureObject, report: FeatureReport) {
    const { byControl, yaml } = partitionProblems(
      report.problems,
      featureControls,
    );
    this.featureShown = featureFormData(feature);
    const change = (value: Record<string, unknown>) => {
      // Apply onto the latest saved object: a second change can arrive
      // before the render that follows the first.
      const current = this.feature ?? feature;
      const next = applyFeatureChange(current, this.featureShown, value);
      if (next) this.commit(next);
    };
    const saved = featureItems(feature);
    return html`<div class="stack">
      <div class="pair">
        <div>
          ${this.renderField(alignmentSchema, this.featureShown, change)}
          ${this.renderProblems(byControl.get("alignment"))}
        </div>
        <div>
          ${this.renderField(itemHeightSchema, this.featureShown, change, {
            helper: "Visible indicator and chip height.",
          })}
          ${this.renderProblems(byControl.get("item_height"))}
        </div>
      </div>
      ${
        saved.length === 0
          ? html`<div class="empty">Add an item to get started</div>`
          : html`<ul class="item-list">
              ${report.items.map((item) =>
                this.renderRow(item, saved[item.index], saved.length),
              )}
            </ul>`
      }
      <div class="actions">
        <button
          class="text-button"
          type="button"
          @click=${() => this.add("entity")}
        >
          <ha-icon icon="mdi:plus"></ha-icon>Add entity item
        </button>
        <button
          class="text-button"
          type="button"
          @click=${() => this.add("template")}
        >
          <ha-icon icon="mdi:plus"></ha-icon>Add template item
        </button>
      </div>
      ${
        yaml.length
          ? this.renderYaml(
              undefined,
              yaml,
              "These settings have no visual control. Edit them in YAML.",
            )
          : nothing
      }
    </div>`;
  }

  private renderPreview(item: ItemReport) {
    const view = item.entry.view;
    if (!view)
      return html`<span class="preview unavailable"
        ><ha-icon icon="mdi:eye-off-outline" aria-hidden="true"></ha-icon
      ></span>`;
    return html`<span
      class="preview ${view.appearance}"
      style=${view.color ? `--preview-color: ${view.color}` : nothing}
    >
      ${
        view.iconState
          ? html`<ha-state-icon
              .hass=${this._hass}
              .stateObj=${view.iconState}
              aria-hidden="true"
            ></ha-state-icon>`
          : html`<ha-icon .icon=${view.icon} aria-hidden="true"></ha-icon>`
      }
      ${
        view.marker
          ? html`<span class="marker" aria-hidden="true">?</span>`
          : nothing
      }
    </span>`;
  }

  private renderRow(item: ItemReport, raw: unknown, count: number) {
    const { index, name, diagnostic } = item;
    const first = index === 0;
    const last = index === count - 1;
    const warnings = item.warnings.length;
    const button = (
      label: string,
      icon: string,
      disabled: boolean,
      action: () => void,
    ) =>
      html`<button
        class="icon-button"
        type="button"
        aria-label=${label}
        aria-disabled=${disabled ? "true" : "false"}
        @click=${(event: Event) => {
          event.stopPropagation();
          if (!disabled) action();
        }}
      >
        <ha-icon icon=${icon}></ha-icon>
      </button>`;
    return html`<li class="item-row" @click=${() => this.openIndex(index)}>
      ${this.renderPreview(item)}
      <div class="grow">
        <div class="name">${name}</div>
        <div class="summary ${diagnostic ? "not-shown" : ""}">
          ${summarize(item, raw)}
        </div>
      </div>
      ${
        diagnostic
          ? html`<ha-icon
              class="error-icon"
              icon="mdi:alert-circle"
              title=${`Not shown: ${notShownReason(diagnostic)}`}
            ></ha-icon>`
          : warnings
            ? html`<span class="badge"
                ><ha-icon icon="mdi:alert" aria-hidden="true"></ha-icon
                >${warnings} ${warnings === 1 ? "warning" : "warnings"}</span
              >`
            : nothing
      }
      ${button(`Move ${name} up`, "mdi:arrow-up", first, () =>
        this.move(index, -1),
      )}
      ${button(`Move ${name} down`, "mdi:arrow-down", last, () =>
        this.move(index, 1),
      )}
      ${button(`Edit ${name}`, "mdi:pencil", false, () => this.openIndex(index))}
      ${button(`Delete ${name}`, "mdi:delete", false, () => this.removeAt(index))}
    </li>`;
  }

  // ---- Item view --------------------------------------------------------

  private renderItemView(
    feature: FeatureObject,
    item: ItemReport,
    index: number,
  ) {
    const raw = featureItems(feature)[index];
    const record = isRecord(raw) ? raw : undefined;
    const type = record?.type;
    return html`<div class="stack">
      <button class="back" type="button" @click=${() => this.close()}>
        <ha-icon icon="mdi:arrow-left" aria-hidden="true"></ha-icon>${item.name}
      </button>
      ${
        // The reserved `area` type and other unusable types get no selector,
        // so their configuration stays untouched.
        type === "entity" || type === "template"
          ? this.renderField(
              typeSchema[0] as FormSchemaItem,
              { type },
              (value) => this.changeType(index, value.type),
            )
          : nothing
      }
      ${
        item.diagnostic
          ? html`<div class="diagnostic">
              ${formatProblem(item.diagnostic)}
            </div>`
          : nothing
      }
      ${
        record && type === "entity"
          ? this.renderEntityFields(feature, item, record, index)
          : nothing
      }
      ${
        record && type === "template"
          ? this.renderTemplateFields(feature, item, record, index)
          : nothing
      }
      ${
        record && type !== "entity" && type !== "template"
          ? this.renderYaml(
              undefined,
              item.warnings,
              "Correct this item in YAML; its configuration is kept as it is.",
            )
          : nothing
      }
      ${
        !record
          ? this.renderYaml(
              undefined,
              [],
              "Correct this item in YAML; its configuration is kept as it is.",
            )
          : nothing
      }
    </div>`;
  }

  private renderTemplateFields(
    feature: FeatureObject,
    item: ItemReport,
    record: Record<string, unknown>,
    index: number,
  ) {
    const form = templateFormState(record);
    const controls = shownTemplateControls(form);
    this.shown = { data: form.data, controls };
    const { byControl, yaml } = partitionProblems(
      [...item.warnings, ...item.hints],
      controls,
    );
    const previews =
      item.config.kind === "template"
        ? previewTemplateFields(item.config, this._hass)
        : {};
    const change = (value: Record<string, unknown>) => {
      const current = this.feature ?? feature;
      const latest = featureItems(current)[index];
      if (!isRecord(latest)) return;
      const next = applyTemplateChange(
        latest,
        this.shown.data,
        value,
        this.shown.controls,
      );
      if (next) this.commitOpen(replaceItem(current, index, next));
    };
    const field = (
      schema: FormSchemaItem,
      options: { label?: string; helper?: string } = {},
    ) =>
      html`<div>
        ${this.renderField(schema, form.data, change, options)}
        ${this.renderProblems(byControl.get(schema.name))}
      </div>`;
    const templateField = (name: PreviewKey, label: string) => {
      const preview = previews[name];
      return html`<div>
        ${this.renderField(
          { name, selector: { template: { preview: false } } },
          form.data,
          change,
          { label },
        )}
        ${
          preview
            ? html`<div class="template-preview" data-field=${name}>
                ${preview}
              </div>`
            : nothing
        }
        ${this.renderProblems(byControl.get(name))}
      </div>`;
    };
    return html`
      ${field({ name: "entity", selector: { entity: {} } })}
      ${templateField("text", "Text")} ${templateField("active", "Active")}
      ${templateField("icon", "Icon")} ${templateField("name", "Name")}
      ${templateField("color", form.ruleItem ? "Active color" : "Icon color")}
      <p class="note">
        Templates run in the browser through
        <a
          href="https://github.com/Nerwyn/ha-nunjucks"
          target="_blank"
          rel="noopener noreferrer"
          >ha-nunjucks</a
        >, not Home Assistant's server-side templates. Results can differ from
        Developer Tools; check the live result under each field.
      </p>
      ${
        controls.has("hide_when_inactive")
          ? field({ name: "hide_when_inactive", selector: { boolean: {} } })
          : nothing
      }
      ${field(
        {
          name: "tap_action",
          selector: {
            ui_action: {
              default_action: form.entityId ? "more-info" : "none",
              actions: tapActions,
            },
          },
        },
        { helper: `Default: ${form.entityId ? "More info" : "None"}` },
      )}
      ${this.renderYaml(
        conditionSummary(record.visibility),
        yaml,
        "Edit visibility conditions, style_vars, and other YAML-only settings in YAML.",
      )}
    `;
  }

  private renderEntityFields(
    feature: FeatureObject,
    item: ItemReport,
    record: Record<string, unknown>,
    index: number,
  ) {
    const form = entityFormState(record);
    const controls = shownEntityControls(form);
    this.shown = { data: form.data, controls };
    const { byControl, yaml } = partitionProblems(
      [...item.warnings, ...item.hints],
      controls,
    );
    const view = item.entry.view;
    const change = (value: Record<string, unknown>) => {
      const current = this.feature ?? feature;
      const latest = featureItems(current)[index];
      if (!isRecord(latest)) return;
      const next = applyEntityChange(
        latest,
        this.shown.data,
        value,
        this.shown.controls,
      );
      if (next) this.commitOpen(replaceItem(current, index, next));
    };
    const field = (
      schema: FormSchemaItem,
      options: { label?: string; helper?: string } = {},
    ) =>
      html`<div>
        ${this.renderField(schema, form.data, change, options)}
        ${this.renderProblems(byControl.get(schema.name))}
      </div>`;
    const colorSelector = {
      ui_color: {
        include_state: false,
        include_none: false,
        ...(form.ruleItem ? { default_color: "primary" } : {}),
      },
    };
    return html`
      ${
        // Not marked required: a required picker has no clear control, and
        // clearing the entity must return the item to the stub's diagnostic.
        field({ name: "entity", selector: { entity: {} } })
      }
      ${field({ name: "state_content", selector: { boolean: {} } })}
      ${field(
        {
          name: "active_states",
          selector: {
            state: {
              ...(form.entityId ? { entity_id: form.entityId } : {}),
              multiple: true,
            },
          },
        },
        form.activeStatesPlaceholder
          ? { helper: form.activeStatesPlaceholder }
          : {},
      )}
      ${field({
        name: "icon",
        selector: { icon: { placeholder: "Automatic" } },
      })}
      ${field(
        {
          name: "name",
          selector: { entity_name: {} },
          context: { entity: "entity" },
        },
        form.data.name === undefined
          ? { helper: `Automatic: ${view?.name ?? "the entity's name"}` }
          : {},
      )}
      ${field(
        { name: "color", selector: colorSelector },
        {
          label: form.ruleItem ? "Active color" : "Icon color",
          ...(form.ruleItem ? {} : { helper: "Neutral" }),
        },
      )}
      ${
        controls.has("hide_when_inactive")
          ? field({ name: "hide_when_inactive", selector: { boolean: {} } })
          : nothing
      }
      ${field(
        {
          name: "tap_action",
          selector: {
            ui_action: { default_action: "more-info", actions: tapActions },
          },
        },
        { helper: "Default: More info" },
      )}
      ${this.renderYaml(
        conditionSummary(record.visibility),
        yaml,
        "Edit visibility conditions, style_vars, and other YAML-only settings in YAML.",
      )}
    `;
  }
}

if (!customElements.get(editorTag))
  customElements.define(editorTag, AreaHubStatusEditor);
