import { type PreparedStyleVars, prepareStyleVars } from "../style-vars";
import type { StyleEntries } from "./common-fields";
import type { Problem } from "./problems";
import { featureStyleSchema, itemStyleSchema } from "./style-schema";

export interface StyleOverrides {
  values: ReadonlyMap<string, string>;
  problems: Problem[];
}

const none: StyleOverrides = { values: new Map(), problems: [] };

/**
 * Static CSS checks do not depend on state, so each configured map is prepared
 * once. Parsing copies each map, so the object is fresh for every
 * configuration and works as the cache key. Each path still has its own
 * entry: it fixes the scope and the paths in warnings.
 */
const prepared = new WeakMap<object, Map<string, PreparedStyleVars>>();

function resolve(
  entries: StyleEntries,
  basePath: string,
  rawHass: unknown,
  create: () => PreparedStyleVars,
  context?: Readonly<Record<string, unknown>>,
): StyleOverrides {
  if (Object.keys(entries).length === 0) return none;
  let byPath = prepared.get(entries);
  if (!byPath) prepared.set(entries, (byPath = new Map()));
  let styles = byPath.get(basePath);
  if (!styles) byPath.set(basePath, (styles = create()));
  const resolved = styles.resolve(rawHass, context);
  return {
    values: resolved.values,
    problems: resolved.problems.map(({ path, message }): Problem => ({
      level: "warning",
      path,
      message,
    })),
  };
}

/** Feature-scope overrides; they land on the feature's host element. */
export function resolveFeatureStyles(
  entries: StyleEntries,
  rawHass: unknown,
): StyleOverrides {
  return resolve(entries, "style_vars", rawHass, () =>
    prepareStyleVars(entries, featureStyleSchema, "style_vars"),
  );
}

/**
 * Item-scope overrides. An item with a valid `entity` also passes it to the
 * item's style templates as the variable `entity`.
 */
export function resolveItemStyles(
  entries: StyleEntries,
  index: number,
  rawHass: unknown,
  entityId?: string,
): StyleOverrides {
  const basePath = `items[${index}].style_vars`;
  return resolve(
    entries,
    basePath,
    rawHass,
    () => prepareStyleVars(entries, itemStyleSchema, basePath),
    entityId ? { entity: entityId } : undefined,
  );
}
