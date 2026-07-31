import { listen } from "@tauri-apps/api/event";

import { invokeTauri } from "@/shared/api/tauri";

/** Start (or re-point) the debounced filesystem watch on the given vault path. */
export function startCortexWatch(path: string): Promise<void> {
  return invokeTauri<void>("watch_cortex", { path });
}

/**
 * Subscribe to on-disk Cortex changes. Resolves to an unlisten function — call it
 * on cleanup. Fires (debounced in Rust) whenever a vault file changes.
 */
export function onCortexChanged(callback: () => void): Promise<() => void> {
  return listen("cortex-changed", () => callback());
}
