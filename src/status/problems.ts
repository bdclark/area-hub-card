/**
 * A configuration or runtime problem found while resolving the status feature.
 * `diagnostic` stops one item from rendering, `warning` makes one field use its
 * fallback, and `hint` is advice only. `path` is relative to the feature object.
 */
export type ProblemLevel = "diagnostic" | "warning" | "hint";

export interface Problem {
  level: ProblemLevel;
  path: string;
  message: string;
}

export function warning(path: string, message: string): Problem {
  return { level: "warning", path, message };
}

export function diagnostic(path: string, message: string): Problem {
  return { level: "diagnostic", path, message };
}

/** Text in the card editor's format: the path, a colon, then the problem. */
export function formatProblem(problem: Problem): string {
  return `${problem.path}: ${problem.message}`;
}
