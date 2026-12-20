import { isRecord } from "../shared/is-record";
import { statusFeatureType } from "./config";

/** The element tag Home Assistant derives from `custom:area-hub-status`. */
export const statusFeatureTag = statusFeatureType.slice("custom:".length);

/** The visual editor, returned by the feature class's `getConfigElement`. */
export const editorTag = `${statusFeatureTag}-editor`;

declare global {
  interface Window {
    customCardFeatures?: {
      type: string;
      name?: string;
      configurable?: boolean;
      isSupported?: (hass: unknown, context: unknown) => boolean;
    }[];
  }
}

/**
 * Offer the feature only where the host provides an area. Native Area Card and
 * Area Hub Card both pass `area_id`, so the host itself cannot be told apart.
 */
export function isSupported(_hass: unknown, context: unknown): boolean {
  return (
    isRecord(context) &&
    typeof context.area_id === "string" &&
    context.area_id !== ""
  );
}

/** Both supported Home Assistant versions call this when the feature is added. */
export function getStubConfig(): { type: string; items: never[] } {
  return { type: statusFeatureType, items: [] };
}

/**
 * Add the picker entry and define the element, each only if absent, so loading
 * the dashboard resource twice leaves one registration.
 */
export function registerStatusFeature(element: CustomElementConstructor): void {
  if (!customElements.get(statusFeatureTag))
    customElements.define(statusFeatureTag, element);
  const features = (window.customCardFeatures ??= []);
  if (!features.some((feature) => feature.type === statusFeatureTag))
    features.push({
      type: statusFeatureTag,
      name: "Area Hub Status",
      // The feature class supplies its editor through `getConfigElement`.
      configurable: true,
      isSupported,
    });
}
