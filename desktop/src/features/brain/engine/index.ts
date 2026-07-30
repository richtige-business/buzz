/**
 * Facet Graph Engine (Brain view) — public surface.
 *
 * Vendored from the deins facet-graph engine plus the Cortex vault-extraction
 * seam (`cortexToFacetNodes`). Pipeline: read_cortex → cortexToFacetNodes →
 * derive → layout → render. The 3D dendrite geometry is added with increment 1b.
 */

export type {
  Edge,
  Facet,
  FacetType,
  Graph,
  Hub,
  Node,
  NodeKind,
  Value,
} from "./types.ts";
export { AGENT_FACETS, FACET_TYPES, KNOWLEDGE_FACETS } from "./types.ts";
export { normalise, type NormaliseOptions } from "./normalise.ts";
export { DEFAULT_HUB_THRESHOLD, derive, type DeriveOptions } from "./derive.ts";
export {
  layout,
  MIN_SEPARATION,
  type LayoutOptions,
  type LayoutResult,
  type Placed,
} from "./layout.ts";
export { ALIASES, LABELS, label } from "./aliases.ts";
export { cortexToFacetNodes, type CortexFile } from "./cortexToFacetNodes.ts";
