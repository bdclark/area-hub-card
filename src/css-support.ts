/** Whether the browser accepts `value` for the CSS `property`. */
export function supportsCssValue(property: string, value: string): boolean {
  if (typeof CSS !== "undefined" && typeof CSS.supports === "function") {
    return CSS.supports(property, value);
  }
  // Test environments without CSS.supports fall back to a style probe.
  const probe = document.createElement("div");
  probe.style.setProperty(property, value);
  return probe.style.getPropertyValue(property) !== "";
}

export function isCustomPropertyName(key: string): boolean {
  // CSS.supports rejects malformed property names in the browser. The regexp
  // covers the same ordinary identifier forms in test environments without it.
  if (typeof CSS !== "undefined" && typeof CSS.supports === "function") {
    return CSS.supports(key, "initial") && key.startsWith("--");
  }
  return /^--(?:[A-Za-z_]|[^\p{ASCII}])(?:[A-Za-z0-9_-]|[^\p{ASCII}])*$/u.test(
    key,
  );
}
