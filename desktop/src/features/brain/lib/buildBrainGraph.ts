/**
 * The Brain view data pipeline: local Cortex → faceted graph → laid-out graph.
 *
 * Dual-source (local + relay) is the target; this is the local half. The relay
 * half merges additional nodes here later without changing the render layer.
 */

import {
  type Graph,
  type LayoutResult,
  cortexToFacetNodes,
  derive,
  layout,
} from "@/features/brain/engine";
import { getCortexPath } from "./cortexPath.ts";
import { readCortex } from "./readCortex.ts";

export interface BrainGraph {
  graph: Graph;
  layout: LayoutResult;
}

/** Read the vault at `path` and derive the laid-out facet graph. */
export async function loadBrainGraph(
  path: string = getCortexPath(),
): Promise<BrainGraph> {
  const files = await readCortex(path);
  const graph = derive(cortexToFacetNodes(files));
  return { graph, layout: layout(graph) };
}
