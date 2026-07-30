/**
 * The configured Cortex vault path (local source of the Brain view).
 *
 * Configurable from the start: persisted in localStorage, overridable in the
 * Brain view. A native directory picker replaces the dev default later.
 */

const KEY = "brain.cortexPath";

/** Dev default — the workspace Cortex vault. Replaced by a picker later. */
export const DEFAULT_CORTEX_PATH = "/Users/lucrobuste/agent-workspace/cortex";

export function getCortexPath(): string {
  try {
    return localStorage.getItem(KEY) || DEFAULT_CORTEX_PATH;
  } catch {
    return DEFAULT_CORTEX_PATH;
  }
}

export function setCortexPath(path: string): void {
  try {
    localStorage.setItem(KEY, path.trim());
  } catch {
    // Non-fatal: the view falls back to the default path.
  }
}
