import { isRecord } from "../../shared/is-record";

// Home Assistant requires objects with string types and uses their identity for
// list operations. Display-only placeholders keep every original index reachable.
export class EditorFeatures {
  readonly features: Record<string, unknown>[];
  private readonly originals = new Map<Record<string, unknown>, unknown>();

  constructor(
    saved: readonly unknown[],
    issues: readonly (string | undefined)[],
  ) {
    this.features = saved.map((feature, index) => {
      const display =
        issues[index] || !isRecord(feature) || typeof feature.type !== "string"
          ? {
              type: `Invalid feature: ${issues[index] ?? `features[${index}]: correct this feature in YAML.`}`,
            }
          : { ...feature };
      this.originals.set(display, feature);
      return display;
    });
  }

  restore(features: readonly unknown[]): unknown[] {
    return features.map((feature) =>
      isRecord(feature) && this.originals.has(feature)
        ? this.originals.get(feature)
        : feature,
    );
  }
}
