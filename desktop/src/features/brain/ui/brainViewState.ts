import {
  type BrainGraph,
  buildBrainGraph,
} from "@/features/brain/lib/buildBrainGraph";
import { composeCortex } from "@/features/brain/lib/cortexComposition";
import type { CortexModule } from "@/features/brain/lib/cortexModule";

export type BrainViewMode = "document" | "graph" | "brain";

export type BrainViewState = {
  mode: BrainViewMode;
  selectedDocumentId: string | null;
};

export function toggleMountedModule(
  mountedIds: ReadonlySet<string>,
  moduleId: string,
): Set<string> {
  const next = new Set(mountedIds);
  if (next.has(moduleId)) next.delete(moduleId);
  else next.add(moduleId);
  return next;
}

export function initialMountedModuleIds(
  modules: readonly CortexModule[],
): Set<string> {
  const ids = new Set(modules.map((module) => module.id));
  const roots = modules
    .filter((module) => !module.parentId || !ids.has(module.parentId))
    .map((module) => module.id);
  return new Set(roots.length > 0 ? roots : modules.map((module) => module.id));
}

export function reconcileMountedModuleIds(
  mountedIds: ReadonlySet<string>,
  modules: readonly CortexModule[],
): Set<string> {
  const validIds = new Set(modules.map((module) => module.id));
  const reconciled = new Set([...mountedIds].filter((id) => validIds.has(id)));
  if (mountedIds instanceof Set && reconciled.size === mountedIds.size) {
    return mountedIds;
  }
  return reconciled;
}

export function effectiveMountedModuleIds(
  modules: readonly CortexModule[],
  mountedIds: ReadonlySet<string>,
): Set<string> {
  const effective = new Set(
    modules
      .filter((module) => mountedIds.has(module.id))
      .map((module) => module.id),
  );
  let changed = true;
  while (changed) {
    changed = false;
    for (const module of modules) {
      if (
        module.parentId &&
        effective.has(module.parentId) &&
        !effective.has(module.id)
      ) {
        effective.add(module.id);
        changed = true;
      }
    }
  }
  return effective;
}

export function changeBrainView(
  state: BrainViewState,
  mode: BrainViewMode,
): BrainViewState {
  return { ...state, mode };
}

export function buildBrainComposition(
  modules: readonly CortexModule[],
  mountedIds: ReadonlySet<string>,
): BrainGraph {
  return buildBrainGraph(composeCortex(modules, [...mountedIds]));
}

function moduleIsComposed(
  modules: readonly CortexModule[],
  mountedIds: ReadonlySet<string>,
  moduleId: string,
): boolean {
  const byId = new Map(modules.map((module) => [module.id, module]));
  const visited = new Set<string>();
  let currentId: string | null = moduleId;
  while (currentId && !visited.has(currentId)) {
    if (mountedIds.has(currentId)) return true;
    visited.add(currentId);
    currentId = byId.get(currentId)?.parentId ?? null;
  }
  return false;
}

export function buildScopedBrainComposition(
  modules: readonly CortexModule[],
  mountedIds: ReadonlySet<string>,
  scopeModuleId: string | null,
  activeComposition?: BrainGraph,
): BrainGraph {
  if (!scopeModuleId) {
    return activeComposition ?? buildBrainComposition(modules, mountedIds);
  }
  if (!moduleIsComposed(modules, mountedIds, scopeModuleId)) {
    return buildBrainGraph([]);
  }
  return buildBrainGraph(composeCortex(modules, [scopeModuleId]));
}
