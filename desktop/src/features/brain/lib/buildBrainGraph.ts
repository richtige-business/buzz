/**
 * The Brain view data pipeline: composed Cortex → faceted graph → laid-out graph.
 *
 * Source adapters preserve the legacy local + relay loading path while the graph
 * itself derives only from the supplied Cortex corpus.
 */

import {
  type CortexFile,
  type Graph,
  type LayoutResult,
  cortexToFacetNodes,
  derive,
  layout,
} from "@/features/brain/engine";
import { composeCortex } from "./cortexComposition.ts";
import { getCortexPath } from "./cortexPath.ts";
import {
  createLocalCortexSource,
  createRelayCortexSource,
} from "./cortexSources.ts";

export interface BrainGraph {
  graph: Graph;
  layout: LayoutResult;
}

/** Derive the laid-out graph from an already composed Cortex corpus. */
export function buildBrainGraph(corpus: readonly CortexFile[]): BrainGraph {
  const graph = derive(cortexToFacetNodes(corpus));
  return { graph, layout: layout(graph) };
}

/**
 * Derive a graph from a composed corpus, or load the legacy local and relay
 * sources through their adapter. The relay half is best-effort, so a relay error
 * falls back to local-only and the view works offline.
 */
export async function loadBrainGraph(
  corpusOrPath: readonly CortexFile[] | string = getCortexPath(),
): Promise<BrainGraph> {
  if (typeof corpusOrPath !== "string") return buildBrainGraph(corpusOrPath);

  const localSource = createLocalCortexSource(corpusOrPath);
  const relaySource = createRelayCortexSource();
  const [local, relay] = await Promise.all([
    localSource.load(),
    relaySource.load().catch(() => null),
  ]);
  const modules = relay === null ? [local] : [local, relay];
  return buildBrainGraph(
    composeCortex(
      modules,
      modules.map((module) => module.id),
    ),
  );
}
