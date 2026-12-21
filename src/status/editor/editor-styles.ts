import { css } from "lit";

/** Styles of the status feature's visual editor. */
export const editorStyles = css`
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
  a.icon-button {
    color: inherit;
    cursor: pointer;
    text-decoration: none;
  }
  .icon-button[aria-disabled="true"] {
    opacity: 0.35;
    cursor: default;
  }
  .item-header {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .item-header .back {
    flex: 1;
    min-width: 0;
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
