/**
 * The configured Cortex vault path (local source of the Brain view).
 *
 * Configurable from the start: persisted in localStorage, overridable in the
 * Brain view. A native directory picker replaces the dev default later.
 */

const KEY = "brain.cortexPath";

/** Local default — the single canonical Deins Cortex vault. */
export const DEFAULT_CORTEX_PATH = "/Users/lucrobuste/Desktop/Deins/cortex";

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
