import type { CortexFile } from "@/features/brain/engine";

import type { CortexModule, CortexModuleId } from "./cortexModule.ts";

/**
 * Compose mounted Cortex modules into one graph-ready corpus.
 *
 * A mounted module includes all of its descendants. Module and document
 * duplicates are resolved by retaining their first occurrence in input order.
 */
export function composeCortex(
  modules: readonly CortexModule[],
  mountedIds: readonly CortexModuleId[],
): CortexFile[] {
  const modulesById = new Map<CortexModuleId, CortexModule>();
  for (const module of modules) {
    if (!modulesById.has(module.id)) modulesById.set(module.id, module);
  }

  const activeModuleIds = new Set<CortexModuleId>();
  for (const id of mountedIds) {
    if (modulesById.has(id)) activeModuleIds.add(id);
  }

  let addedDescendant: boolean;
  do {
    addedDescendant = false;
    for (const module of modulesById.values()) {
      if (
        module.parentId !== null &&
        activeModuleIds.has(module.parentId) &&
        !activeModuleIds.has(module.id)
      ) {
        activeModuleIds.add(module.id);
        addedDescendant = true;
      }
    }
  } while (addedDescendant);

  const filesByPath = new Map<string, CortexFile>();
  for (const module of modulesById.values()) {
    if (!activeModuleIds.has(module.id)) continue;
    for (const file of module.files) {
      if (!filesByPath.has(file.path)) filesByPath.set(file.path, file);
    }
  }
  return [...filesByPath.values()];
}
