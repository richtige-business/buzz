/**
 * Cortex-screen settings. Deliberately localStorage, matching the existing
 * `features/brain/lib/cortexPath.ts` — this phase adds no settings backend.
 */

const PATH_KEY = "cortex.vaultPath";
const UI_KEY = "cortex.newUi";
const IGNORES_KEY = "cortex.ignores";

/**
 * Folder names kept out of the index. Configuration, not hard-wired logic —
 * the Rust side falls back to the same list when this is empty.
 */
export const DEFAULT_IGNORES = [
  ".git",
  ".buzz",
  ".obsidian",
  ".next",
  "node_modules",
  "venv",
  "__pycache__",
  "dist",
  "build",
  ".worktrees",
  "raw",
  "code",
  "demo-wikis",
  "archive",
];

/** Falls back to the legacy brain path so an existing setup keeps working. */
export function getCortexVaultPath(): string {
  try {
    return (
      localStorage.getItem(PATH_KEY) ||
      localStorage.getItem("brain.cortexPath") ||
      ""
    );
  } catch {
    return "";
  }
}

export function setCortexVaultPath(path: string): void {
  try {
    localStorage.setItem(PATH_KEY, path.trim());
  } catch {
    // A blocked localStorage is not worth failing the screen over.
  }
}

/** Which Brain implementation the route renders. Defaults to the new one. */
export function getCortexUiEnabled(): boolean {
  try {
    return localStorage.getItem(UI_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setCortexUiEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(UI_KEY, enabled ? "1" : "0");
  } catch {
    // Ignored, as above.
  }
}

export function getCortexIgnores(): string[] {
  try {
    const raw = localStorage.getItem(IGNORES_KEY);
    if (!raw) return DEFAULT_IGNORES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every((v) => typeof v === "string")
      ? parsed
      : DEFAULT_IGNORES;
  } catch {
    return DEFAULT_IGNORES;
  }
}

export function setCortexIgnores(ignores: readonly string[]): void {
  try {
    localStorage.setItem(IGNORES_KEY, JSON.stringify(ignores));
  } catch {
    // Ignored, as above.
  }
}
