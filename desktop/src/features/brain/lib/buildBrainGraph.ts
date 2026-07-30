/**
 * The Brain view data pipeline: local Cortex → faceted graph → laid-out graph.
 *
 * Dual-source (local + relay) is the target; this is the local half. The relay
 * half merges additional nodes here later without changing the render layer.
 */

import {
  type CortexFile,
  type Graph,
  type LayoutResult,
  cortexToFacetNodes,
  derive,
  layout,
} from "@/features/brain/engine";
import { getCortexPath } from "./cortexPath.ts";
import { mergeCortexFiles } from "./mergeCortexFiles.ts";
import { readCortex, readRelayBrain } from "./readCortex.ts";

export interface BrainGraph {
  graph: Graph;
  layout: LayoutResult;
}

/**
 * Dual-source load: read the local vault at `path` AND brain notes from the relay,
 * merge them (local wins), then derive the laid-out facet graph. The relay half is
 * best-effort — a relay error falls back to local-only so the view works offline.
 */
export async function loadBrainGraph(
  path: string = getCortexPath(),
): Promise<BrainGraph> {
  const [local, relay] = await Promise.all([
    readCortex(path),
    readRelayBrain().catch(() => [] as CortexFile[]),
  ]);
  const graph = derive(cortexToFacetNodes(mergeCortexFiles(local, relay)));
  return { graph, layout: layout(graph) };
}
