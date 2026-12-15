import { isRecord } from "./config";
import {
  areaControlsForHost,
  customFeatureTag,
  featureIssue,
} from "./feature-resolution";
import { ensureFeatureHost } from "./ha-feature-host";

interface FeatureEntry {
  feature: unknown;
  key: string | undefined;
  issue: string | undefined;
  pending: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
}

export function rejectedFeatureIssue(index: number, detail: string): string {
  const unknownType = detail.startsWith("Unknown type encountered:");
  return `features[${index}]${unknownType ? ".type" : ""}: ${detail.split("\n")[0]}; ${unknownType ? "choose a supported feature type" : "correct this feature in YAML"}.`;
}

// Both surfaces use the running frontend's registered feature constructors. A
// detached setConfig probe checks rejection without rendering or operating controls.
export class FeatureDiagnostics {
  private entries: FeatureEntry[] = [];
  private active = false;
  private ready = false;
  private loading = false;
  private generation = 0;
  private loadError: string | undefined;

  constructor(private readonly changed: () => void) {}

  connect(): void {
    if (this.active) return;
    this.active = true;
    this.generation++;
    this.ready = !!customElements.get("hui-card-features");
    this.entries.forEach((entry, index) => this.resolve(entry, index));
    this.load();
  }

  private load(): void {
    if (!this.active || this.ready || this.loading || !this.entries.length)
      return;
    this.loading = true;
    const generation = this.generation;
    void ensureFeatureHost().then(
      () => {
        if (!this.active || generation !== this.generation) return;
        this.loading = false;
        this.ready = true;
        this.loadError = undefined;
        this.entries.forEach((entry, index) => this.validate(entry, index));
        this.changed();
      },
      () => {
        if (!this.active || generation !== this.generation) return;
        this.loading = false;
        this.loadError =
          "Home Assistant feature helpers could not load; reload the dashboard or check its resources.";
        this.changed();
      },
    );
  }

  disconnect(): void {
    this.active = false;
    this.loading = false;
    this.generation++;
    for (const entry of this.entries) clearTimeout(entry.timer);
    this.entries = [];
  }

  setFeatures(features: readonly unknown[]): void {
    const previous = this.entries;
    this.entries = features.map((feature, index) => {
      const key = JSON.stringify(feature);
      const old = previous[index];
      if (old && old.key === key) return old;
      if (
        old &&
        customFeatureTag(feature) !== undefined &&
        customFeatureTag(old.feature) === customFeatureTag(feature) &&
        !customElements.get(customFeatureTag(feature)!)
      ) {
        // Only changing the type restarts a missing resource's grace period.
        old.feature = feature;
        old.key = key;
        return old;
      }
      const entry: FeatureEntry = {
        feature,
        key,
        issue: undefined,
        pending: false,
        timer: undefined,
      };
      return entry;
    });
    previous.forEach((entry, index) => {
      if (entry !== this.entries[index]) clearTimeout(entry.timer);
    });
    this.entries.forEach((entry, index) => {
      if (entry !== previous[index] && this.active) this.resolve(entry, index);
    });
    this.load();
  }

  issue(index: number): string | undefined {
    const entry = this.entries[index];
    return (
      entry?.issue ??
      (entry && !entry.pending && this.loadError
        ? `features[${index}]: ${this.loadError}`
        : undefined)
    );
  }

  pending(index: number): boolean {
    return this.entries[index]?.pending ?? false;
  }

  reportHostError(index: number, detail: string): void {
    const entry = this.entries[index];
    if (!entry || entry.issue) return;
    entry.issue = rejectedFeatureIssue(index, detail);
    this.changed();
  }

  private current(entry: FeatureEntry, index: number): boolean {
    return this.active && this.entries[index] === entry;
  }

  private resolve(entry: FeatureEntry, index: number): void {
    entry.issue = featureIssue(entry.feature, index);
    if (entry.issue) return;
    const tag = customFeatureTag(entry.feature);
    if (tag !== undefined && !customElements.get(tag)) {
      entry.pending = true;
      entry.timer = setTimeout(() => {
        if (!this.current(entry, index) || customElements.get(tag)) return;
        entry.pending = false;
        entry.issue = `features[${index}].type: custom feature is not registered; load its dashboard resource or correct the type in YAML.`;
        this.changed();
      }, 2000);
      void customElements
        .whenDefined(tag)
        .then(() => {
          if (!this.current(entry, index)) return;
          clearTimeout(entry.timer);
          entry.pending = false;
          this.validate(entry, index);
          this.changed();
        })
        .catch(() => {
          if (!this.current(entry, index)) return;
          clearTimeout(entry.timer);
          entry.pending = false;
          entry.issue = `features[${index}].type: invalid custom element name; correct the type in YAML.`;
          this.changed();
        });
      return;
    }
    this.validate(entry, index);
  }

  private validate(entry: FeatureEntry, index: number): void {
    if (entry.pending || featureIssue(entry.feature, index)) return;
    if (!isRecord(entry.feature) || typeof entry.feature.type !== "string")
      return;
    const customTag = customFeatureTag(entry.feature);
    if (!customTag && !this.ready) return;
    // Registration owns the pending/missing custom states, even if the native
    // host finishes loading after the grace period has already elapsed.
    if (customTag && !customElements.get(customTag)) return;
    const tag = customTag ?? `hui-${entry.feature.type}-card-feature`;
    if (!customElements.get(tag)) {
      entry.issue = rejectedFeatureIssue(
        index,
        `Unknown type encountered: ${entry.feature.type}`,
      );
      return;
    }
    entry.issue = undefined;
    try {
      const element = document.createElement(tag) as HTMLElement & {
        setConfig?: (config: Record<string, unknown>) => void;
      };
      // A third-party setConfig may normalize its argument; never lend it saved YAML.
      element.setConfig?.(areaControlsForHost(structuredClone(entry.feature)));
    } catch (error) {
      entry.issue = rejectedFeatureIssue(
        index,
        error instanceof Error ? error.message : "invalid nested configuration",
      );
    }
  }
}
