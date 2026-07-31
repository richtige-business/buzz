import type { CortexFile } from "@/features/brain/engine";
import {
  type BigBrainCorpus,
  projectCortexModules,
} from "@/features/brain/port/bigBrainProjection";

import {
  PERSONAL_CORTEX_MODULE_ID,
  importPersonalCortex,
} from "./cortexImport.ts";
import type { CortexModule, CortexModuleId } from "./cortexModule.ts";
import { readRelayBrain } from "./readCortex.ts";
import { subscribeRelayBrain } from "./subscribeRelayBrain.ts";
import { onCortexChanged, startCortexWatch } from "./watchCortex.ts";

/** Stable module identity for legacy brain-bearing relay notes. */
export const RELAY_CORTEX_MODULE_ID = "relay-cortex";

/** Callback that receives freshly loaded modules after one source changes. */
export type CortexModuleUpdate = (modules: readonly CortexModule[]) => void;

/** Callback for a live source reload that could not be completed. */
export type CortexSourceError = (error: unknown) => void;

/** Callback that receives the current module snapshots in source order. */
export type CortexModulesUpdate = (modules: readonly CortexModule[]) => void;

/** Source-agnostic load and live-update boundary for one Cortex module. */
export interface CortexSource {
  /** Stable identity of the module produced by this source. */
  readonly moduleId: CortexModuleId;
  /** Load the source's current module snapshot. */
  load(): Promise<readonly CortexModule[]>;
  /** Subscribe to freshly loaded snapshots after source-specific changes. */
  subscribe(
    onUpdate: CortexModuleUpdate,
    onError?: CortexSourceError,
  ): Promise<() => void>;
}

/** Persistent module snapshots loaded and updated through Cortex sources. */
export interface CortexRuntime {
  /** Load the initial module snapshots. */
  load(): Promise<CortexModule[]>;
  /** Subscribe to recomposed snapshots after one source changes. */
  subscribe(
    onUpdate: CortexModulesUpdate,
    onError?: CortexSourceError,
  ): Promise<() => void>;
}

/** Live Cortex source snapshots projected into the Big Brain domain model. */
export interface BigBrainCortexRuntime {
  /** Load and project the initial source snapshots. */
  load(): Promise<BigBrainCorpus>;
  /** Subscribe to a freshly projected corpus after any source changes. */
  subscribe(
    onUpdate: (corpus: BigBrainCorpus) => void,
    onError?: CortexSourceError,
  ): Promise<() => void>;
}

/** Native operations used by the local Cortex source adapter. */
export type LocalCortexSourceDependencies = {
  importModules(path: string): Promise<readonly CortexModule[]>;
  startWatch(path: string): Promise<void>;
  onChanged(callback: () => void): Promise<() => void>;
};

/** Relay operations used by the relay Cortex source adapter. */
export type RelayCortexSourceDependencies = {
  readFiles(): Promise<CortexFile[]>;
  subscribe(callback: () => void): Promise<() => void>;
};

function reloadSource(
  load: () => Promise<readonly CortexModule[]>,
  onUpdate: CortexModuleUpdate,
  onError: CortexSourceError,
): void {
  void load().then(onUpdate).catch(onError);
}

/**
 * Adapt one local filesystem vault to a stable personal Cortex module.
 *
 * The native filesystem watcher is contained here, so a watch event reloads
 * only this source and reports only this module to the caller.
 */
export function createLocalCortexSource(
  path: string,
  dependencies: LocalCortexSourceDependencies = {
    importModules: importPersonalCortex,
    startWatch: startCortexWatch,
    onChanged: onCortexChanged,
  },
): CortexSource {
  const load = () => dependencies.importModules(path);
  return {
    moduleId: PERSONAL_CORTEX_MODULE_ID,
    load,
    async subscribe(onUpdate, onError = () => {}) {
      await dependencies.startWatch(path);
      return dependencies.onChanged(() =>
        reloadSource(load, onUpdate, onError),
      );
    },
  };
}

/**
 * Adapt existing relay brain files to one stable shared Cortex module.
 *
 * The relay subscription is contained here, so a relay event reloads only this
 * source and reports only this module to the caller.
 */
export function createRelayCortexSource(
  dependencies: RelayCortexSourceDependencies = {
    readFiles: readRelayBrain,
    subscribe: subscribeRelayBrain,
  },
): CortexSource {
  const load = async (): Promise<readonly CortexModule[]> => [
    {
      id: RELAY_CORTEX_MODULE_ID,
      title: "Relay Cortex",
      parentId: null,
      source: "relay",
      visibility: "shared",
      files: await dependencies.readFiles(),
    },
  ];
  return {
    moduleId: RELAY_CORTEX_MODULE_ID,
    load,
    subscribe: (onUpdate, onError = () => {}) =>
      dependencies.subscribe(() => reloadSource(load, onUpdate, onError)),
  };
}

/**
 * Keep current module snapshots while source adapters reload independently.
 *
 * Optional source failures are omitted during initial loading and ignored
 * during subscription, preserving local-only operation when the relay is down.
 */
export function createCortexRuntime(
  sources: readonly CortexSource[],
  optionalModuleIds: readonly CortexModuleId[] = [],
): CortexRuntime {
  const optionalIds = new Set(optionalModuleIds);
  const modulesBySourceId = new Map<CortexModuleId, readonly CortexModule[]>();
  const snapshot = (): CortexModule[] =>
    sources.flatMap((source) => {
      return modulesBySourceId.get(source.moduleId) ?? [];
    });

  return {
    async load() {
      const loaded = await Promise.all(
        sources.map(async (source) => {
          try {
            return { source, modules: await source.load() };
          } catch (error) {
            if (optionalIds.has(source.moduleId)) {
              return { source, modules: null };
            }
            throw error;
          }
        }),
      );
      modulesBySourceId.clear();
      for (const { source, modules } of loaded) {
        if (modules) modulesBySourceId.set(source.moduleId, modules);
      }
      return snapshot();
    },
    async subscribe(onUpdate, onError = () => {}) {
      const unsubscribe: Array<() => void> = [];
      try {
        for (const source of sources) {
          try {
            const stop = await source.subscribe(
              (modules) => {
                modulesBySourceId.set(source.moduleId, modules);
                onUpdate(snapshot());
              },
              (error) => {
                if (!optionalIds.has(source.moduleId)) onError(error);
              },
            );
            unsubscribe.push(stop);
          } catch (error) {
            if (!optionalIds.has(source.moduleId)) throw error;
          }
        }
      } catch (error) {
        for (const stop of unsubscribe) stop();
        throw error;
      }
      return () => {
        for (const stop of unsubscribe) stop();
      };
    },
  };
}

/** Project every snapshot from an existing Cortex runtime without caching UI state. */
export function projectCortexRuntime(
  runtime: CortexRuntime,
): BigBrainCortexRuntime {
  return {
    async load() {
      return projectCortexModules(await runtime.load());
    },
    subscribe(onUpdate, onError) {
      return runtime.subscribe(
        (modules) => onUpdate(projectCortexModules(modules)),
        onError,
      );
    },
  };
}

/** Create the production local-plus-relay Cortex runtime for one vault path. */
export function createBrainCortexRuntime(path: string): CortexRuntime {
  return createCortexRuntime(
    [createLocalCortexSource(path), createRelayCortexSource()],
    [RELAY_CORTEX_MODULE_ID],
  );
}

/** Create the production live Big Brain corpus runtime for one vault path. */
export function createBigBrainCortexRuntime(
  path: string,
): BigBrainCortexRuntime {
  return projectCortexRuntime(createBrainCortexRuntime(path));
}
