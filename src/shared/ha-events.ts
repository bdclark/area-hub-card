/**
 * Dispatch an event for Home Assistant's frontend. Its listeners sit on
 * ancestors outside the element's shadow root, so the event bubbles and is
 * composed.
 */
export function fireEvent(
  target: EventTarget,
  type: string,
  detail: unknown,
): void {
  target.dispatchEvent(
    new CustomEvent(type, { bubbles: true, composed: true, detail }),
  );
}

/** Tell the dashboard editor that a visual editor changed its configuration. */
export function fireConfigChanged(target: EventTarget, config: object): void {
  fireEvent(target, "config-changed", { config });
}

/**
 * Ask Home Assistant to run a tap. Its `hass-action` handler reads
 * `config.tap_action` and runs it, including confirmation.
 */
export function fireTapAction(target: EventTarget, config: object): void {
  fireEvent(target, "hass-action", { config, action: "tap" });
}
