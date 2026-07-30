import type { CortexFile } from "@/features/brain/engine";

/**
 * Merge the two Brain sources into one file set. Local disk is authoritative:
 * on a duplicate path the local file wins, and repeated paths are de-duplicated
 * (first occurrence kept). Relay notes are path-namespaced (`relay/…`) so they
 * normally sit beside local notes rather than colliding.
 */
export function mergeCortexFiles(
  local: readonly CortexFile[],
  relay: readonly CortexFile[],
): CortexFile[] {
  const byPath = new Map<string, CortexFile>();
  for (const file of [...local, ...relay]) {
    if (!byPath.has(file.path)) byPath.set(file.path, file);
  }
  return [...byPath.values()];
}
