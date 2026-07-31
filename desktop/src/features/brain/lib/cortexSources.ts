import type { CortexFile } from "@/features/brain/engine";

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

/** Callback that receives a freshly loaded module after its source changes. */
export type CortexModuleUpdate = (module: CortexModule) => void;

/** Callback for a live source reload that could not be completed. */
export type CortexSourceError = (error: unknown) => void;

/** Source-agnostic load and live-update boundary for one Cortex module. */
export interface CortexSource {
  /** Stable identity of the module produced by this source. */
  readonly moduleId: CortexModuleId;
  /** Load the source's current module snapshot. */
  load(): Promise<CortexModule>;
  /** Subscribe to freshly loaded snapshots after source-specific changes. */
  subscribe(
    onUpdate: CortexModuleUpdate,
    onError?: CortexSourceError,
  ): Promise<() => void>;
}

/** Native operations used by the local Cortex source adapter. */
export type LocalCortexSourceDependencies = {
  importModule(path: string): Promise<CortexModule>;
  startWatch(path: string): Promise<void>;
  onChanged(callback: () => void): Promise<() => void>;
};

/** Relay operations used by the relay Cortex source adapter. */
export type RelayCortexSourceDependencies = {
  readFiles(): Promise<CortexFile[]>;
  subscribe(callback: () => void): Promise<() => void>;
};

function reloadSource(
  load: () => Promise<CortexModule>,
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
    importModule: importPersonalCortex,
    startWatch: startCortexWatch,
    onChanged: onCortexChanged,
  },
): CortexSource {
  const load = () => dependencies.importModule(path);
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
  const load = async (): Promise<CortexModule> => ({
    id: RELAY_CORTEX_MODULE_ID,
    title: "Relay Cortex",
    parentId: null,
    source: "relay",
    visibility: "shared",
    files: await dependencies.readFiles(),
  });
  return {
    moduleId: RELAY_CORTEX_MODULE_ID,
    load,
    subscribe: (onUpdate, onError = () => {}) =>
      dependencies.subscribe(() => reloadSource(load, onUpdate, onError)),
  };
}
