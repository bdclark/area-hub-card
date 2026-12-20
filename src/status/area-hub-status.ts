import { css, html, LitElement, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";
import { applyStyleVars } from "../shared/style-vars";
import "./editor/area-hub-status-editor";
import { parseStatusConfig, type StatusConfig } from "./config";
import { type ItemView, resolveRow, type RowView, sameRow } from "./item-view";
import {
  editorTag,
  getStubConfig,
  registerStatusFeature,
} from "./registration";
import { isRecord } from "../shared/is-record";
import type { TapDispatch } from "./tap-action";

/**
 * The Area Hub Status card feature. It only renders and coordinates updates:
 * configuration, appearance, and labels come from the pure modules beside it.
 */
export class AreaHubStatus extends LitElement {
  static override styles = css`
    :host {
      display: block;
      /* Home Assistant's feature container sets 42px and 12px locally; set the
         compact defaults on this element so they are not inherited. */
      --feature-height: var(--area-hub-status-item-height, 32px);
      --feature-button-spacing: var(--area-hub-status-gap, 6px);
      --feature-border-radius: var(--area-hub-status-border-radius, 999px);
    }
    .row {
      /* One grid row rather than a flex line: when one item grows the row,
         grid sizes its columns again after stretching the items, so an
         indicator's width follows its new height and it stays a circle. A
         flex line fixes widths before it stretches. */
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: max-content;
      align-items: stretch;
      column-gap: var(--feature-button-spacing);
      min-width: 0;
      /* Overflowing content scrolls in the slot; it never widens the host. */
      overflow-x: auto;
      overflow-y: hidden;
      scrollbar-width: thin;
    }
    /* End alignment uses an auto margin rather than justify-content: end,
       which pushes overflowing content past the start edge, out of reach.
       The first column is the only one that takes free space, so the margin
       has room to push the group to the end while it fits; an overflowing
       row has no free space, so it starts at the first item. The column is
       never narrower than its item: a plain auto track can shrink to the
       item's 32px minimum, leaving the item to overlap its neighbors. */
    .row.end {
      grid-template-columns: minmax(max-content, auto);
    }
    .row.end > .item:first-child {
      margin-inline-start: auto;
    }
    .item {
      /* The resolved colors. The item's own color option, and later style
         overrides, arrive as the public variables on this element. */
      --_active-color: var(
        --area-hub-status-active-color,
        var(--primary-color)
      );
      --_neutral-icon: var(--state-icon-color, var(--secondary-text-color));
      position: relative;
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: var(--feature-height);
      min-height: var(--feature-height);
      border: var(--area-hub-status-item-border, none);
      border-radius: var(--feature-border-radius);
      background: var(
        --area-hub-status-neutral-background,
        color-mix(in srgb, var(--primary-text-color) 8%, transparent)
      );
      color: var(--area-hub-status-plain-color, var(--_neutral-icon));
      --mdc-icon-size: var(--area-hub-status-icon-size, 18px);
    }
    .indicator {
      /* A circle at any height, including when another item grows the row. */
      aspect-ratio: 1;
    }
    /* An interactive item whose visible shape is under 24px reserves a 24x24
       layout box around it, so targets do not crowd. Margins reserve the space
       without enlarging the pointer target, which stays the visible shape. */
    .item.interactive {
      margin: calc(max(0px, 24px - var(--feature-height)) / 2);
    }
    .item.inactive,
    .item.unavailable {
      color: var(--area-hub-status-inactive-color, var(--_neutral-icon));
    }
    .item.active {
      /* The tint is computed from the active color alone, so every other
         state is simply the neutral background. */
      background: color-mix(
        in srgb,
        var(--_active-color)
          calc(var(--area-hub-status-active-background-opacity, 0.2) * 100%),
        transparent
      );
      color: var(--area-hub-status-active-icon-color, var(--_active-color));
    }
    .target:focus-visible {
      /* Drawn inside the item, because the scroll container clips an outer
         ring. The inset card-colored band keeps it visible on a solid
         primary-colored active surface. */
      outline: 2px solid var(--primary-color);
      outline-offset: -2px;
      box-shadow: inset 0 0 0 4px var(--card-background-color);
    }
    .chip {
      gap: 4px;
      padding-inline: var(--area-hub-status-chip-padding, 10px);
      max-width: var(--area-hub-status-chip-max-width, 160px);
      font-family: var(--ha-font-family-body);
      font-weight: var(--ha-font-weight-normal, 400);
      font-size: var(--area-hub-status-font-size, var(--ha-font-size-s, 12px));
    }
    .chip-text {
      /* The item's color is the icon color; text has its own. */
      color: var(--area-hub-status-text-color, var(--primary-text-color));
      /* The chip's own max-width caps icon, padding, and text together; the
         text gives way first, so the icon is never clipped. */
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .item.unavailable .chip-text {
      /* The unavailable dash is neutral, like the icon, not primary text. */
      color: inherit;
    }
    .chip-text:empty {
      /* Empty state text must not leave the flex gap behind. */
      display: none;
    }
    ha-icon,
    ha-state-icon {
      display: flex;
      flex: none;
      /* ha-state-icon inherits a 1.4 line height, which would keep an
         indicator taller than a small item_height. The inherited line height
         also reaches the inline icon inside ha-state-icon's shadow tree, where
         its line box is taller than the icon and pushes the glyph below
         center; zero leaves a line box exactly as tall as the icon. */
      height: var(--mdc-icon-size);
      line-height: 0;
    }
    .target {
      /* A native button laid over the item: the item keeps its own layout and
         the button supplies the role, keyboard activation, and focus. */
      position: absolute;
      inset: 0;
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      border: none;
      border-radius: inherit;
      background: none;
      color: inherit;
      font: inherit;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
    }
    .marker {
      position: absolute;
      inset-block-start: 2px;
      inset-inline-end: 3px;
      font-size: 10px;
      font-weight: 700;
      line-height: 1;
      color: var(--primary-text-color);
      text-shadow: 0 0 2px var(--card-background-color);
      pointer-events: none;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    @media (forced-colors: active) {
      .item {
        border: none;
      }
      .item.active {
        border: 1px solid Highlight;
      }
    }
  `;

  static getStubConfig = getStubConfig;

  /**
   * Home Assistant asks the feature class for its editor, as it does for
   * custom cards; without this it falls back to its YAML-only message.
   */
  static getConfigElement(): HTMLElement {
    return document.createElement(editorTag);
  }

  private config: StatusConfig | undefined;
  private row: RowView | undefined;
  private _hass: unknown;
  private _context: { area_id?: string } = {};
  private appliedHostVars: ReadonlyMap<string, string> = new Map();

  constructor() {
    super();
    // Stop clicks here too, so the feature behaves in hosts that do not
    // isolate them. Interactive and passive items, and blank row space, all
    // end at this element.
    this.addEventListener("click", (event) => event.stopPropagation());
  }

  get hass(): unknown {
    return this._hass;
  }

  set hass(value: unknown) {
    const old = this._hass;
    this._hass = value;
    this.requestUpdate("hass", old);
  }

  get context(): unknown {
    return this._context;
  }

  set context(value: unknown) {
    const old = this._context;
    this._context =
      isRecord(value) && typeof value.area_id === "string" && value.area_id
        ? { area_id: value.area_id }
        : {};
    this.requestUpdate("context", old);
  }

  /** Throws only for a malformed feature object, and never edits `value`. */
  setConfig(value: unknown): void {
    this.config = parseStatusConfig(value);
    this.requestUpdate();
  }

  /**
   * Recompute every item on each update, then render only if the resolved
   * view differs from the last one. Home Assistant sends a new `hass` on every
   * state change anywhere, so most updates redraw nothing.
   */
  protected override shouldUpdate(): boolean {
    if (!this.config) return false;
    const next = resolveRow(this.config, this._hass, this._context);
    if (this.row && sameRow(this.row, next)) return false;
    this.row = next;
    return true;
  }

  protected override updated(): void {
    // Feature style overrides and `item_height` share this one path, so an
    // override that disappears is removed rather than left stale.
    const next = this.row?.hostVars ?? new Map<string, string>();
    applyStyleVars(this, this.appliedHostVars, next);
    this.appliedHostVars = next;
  }

  protected override render() {
    const row = this.row;
    if (!row) return nothing;
    // An empty named list is announced as "list, 0 items" by some screen
    // readers, so the role and name exist only while an item is rendered.
    return html`<div
      class="row ${row.alignment}"
      role=${row.listName ? "list" : nothing}
      aria-label=${row.listName ?? nothing}
    >
      ${repeat(
        row.items,
        (item) => item.index,
        (item) => this.renderItem(item),
      )}
    </div>`;
  }

  private fireAction(tap: TapDispatch): void {
    // Home Assistant's hass-action handler resolves the More-info target from
    // tap_action.entity, then entity, and owns navigation and confirmation.
    this.dispatchEvent(
      new CustomEvent("hass-action", {
        bubbles: true,
        composed: true,
        detail: {
          config: { entity: tap.entity, tap_action: tap.tapAction },
          action: "tap",
        },
      }),
    );
  }

  private renderItem(item: ItemView) {
    // Set one property at a time, never through a style string, so a value
    // cannot add declarations of its own. Overrides go in last, so they win
    // over the item's `color` when both set the same variable.
    const style: Record<string, string> = {};
    if (item.color)
      style[
        item.appearance === "active"
          ? "--area-hub-status-active-color"
          : "--area-hub-status-plain-color"
      ] = item.color;
    for (const [key, value] of item.styleVars) style[key] = value;
    const chip = item.chipText !== undefined;
    return html`<div
      class="item ${chip ? "chip" : "indicator"} ${item.appearance} ${item.tap ? "interactive" : ""}"
      role="listitem"
      title=${item.label}
      style=${Object.keys(style).length ? styleMap(style) : nothing}
    >
      ${
        item.iconState
          ? html`<ha-state-icon
              .hass=${this._hass}
              .stateObj=${item.iconState}
              aria-hidden="true"
            ></ha-state-icon>`
          : html`<ha-icon .icon=${item.icon} aria-hidden="true"></ha-icon>`
      }
      ${
        item.marker
          ? html`<span class="marker" aria-hidden="true">?</span>`
          : nothing
      }
      ${
        chip
          ? html`<span class="chip-text" aria-hidden="true"
              >${item.chipText}</span
            >`
          : nothing
      }
      ${
        item.tap
          ? html`<button
              class="target"
              type="button"
              aria-label=${item.label}
              @click=${() => item.tap && this.fireAction(item.tap)}
            ></button>`
          : html`<span class="sr-only">${item.label}</span>`
      }
    </div>`;
  }
}

registerStatusFeature(AreaHubStatus);
