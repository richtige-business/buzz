import type { CortexFile } from "@/features/brain/engine";

import { composeCortex } from "./cortexComposition.ts";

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
  return composeCortex(
    [
      {
        id: "legacy-local-cortex",
        title: "Local Cortex",
        parentId: null,
        source: "local",
        visibility: "private",
        files: [...local],
      },
      {
        id: "legacy-relay-cortex",
        title: "Relay Cortex",
        parentId: null,
        source: "relay",
        visibility: "shared",
        files: [...relay],
      },
    ],
    ["legacy-local-cortex", "legacy-relay-cortex"],
  );
}
