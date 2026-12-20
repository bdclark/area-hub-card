import { isRecord } from "../../shared/is-record";

export function customFeatureTag(feature: unknown): string | undefined {
  if (!isRecord(feature) || typeof feature.type !== "string") return;
  if (!feature.type.startsWith("custom:")) return;
  return feature.type.slice(7);
}

export function featureIssue(
  feature: unknown,
  index: number,
): string | undefined {
  const path = `features[${index}].type`;
  if (!isRecord(feature))
    return `features[${index}]: use a feature object with a type.`;
  if (typeof feature.type !== "string" || !feature.type.trim())
    return `${path}: add a feature type string.`;
  const tag = customFeatureTag(feature);
  if (tag !== undefined) {
    if (!/^[a-z][a-z0-9._-]*-[a-z0-9._-]+$/.test(tag))
      return `${path}: use a registered custom element name containing a hyphen.`;
  }
  return undefined;
}
