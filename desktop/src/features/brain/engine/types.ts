/**
 * Facet Graph Engine — data model.
 *
 * Vendored from the deins facet-graph engine
 * (`deins-pitch/src/facet-graph/`, 2026-07-28). "One engine, three surfaces" —
 * the pitch journey, this Brain view, and the Teams canvas share it. Kept a
 * local copy per the deins-on-buzz decision (vendor now, converge later).
 * Spec: big-brain/docs/superpowers/specs/2026-07-28-facet-graph-engine-design.md §3
 */

/** The fixed facet vocabulary. Adding a type here is a deliberate schema change. */
export const KNOWLEDGE_FACETS = [
  "source",
  "people",
  "time",
  "entity",
  "topic",
] as const;
export const AGENT_FACETS = [
  "model",
  "skills",
  "tools",
  "mandate",
  "bus",
] as const;

/**
 * `narrative` is not part of either five. It is an authoring facet the pitch corpus
 * uses to make the story thread a real relationship between nodes.
 */
export const AUTHORING_FACETS = ["narrative"] as const;

export const FACET_TYPES = [
  ...KNOWLEDGE_FACETS,
  ...AGENT_FACETS,
  ...AUTHORING_FACETS,
] as const;

export type FacetType = (typeof FACET_TYPES)[number];

export type NodeKind =
  | "brand"
  | "agent"
  | "knowledge"
  | "memory"
  | "connector"
  | "capability";

export interface Value {
  /** As authored, kept for display and debugging. */
  raw: string;
  /** Normalised form. Two values match iff their canonical forms are equal. */
  canonical: string;
}

export interface Facet {
  type: FacetType;
  values: Value[];
}

export interface Node {
  id: string;
  kind: NodeKind;
  title: string;
  body: string;
  meta?: string;
  facets: Facet[];
}

export interface Edge {
  a: string;
  b: string;
  facetType: FacetType;
  /** The canonical value that produced this edge. An edge with no reason cannot exist. */
  value: string;
  weight: number;
  confidence: number;
}

/**
 * A facet value shared by more than HUB_THRESHOLD nodes is promoted to its own node;
 * participants connect to it instead of to each other.
 */
export interface Hub {
  id: string;
  facetType: FacetType;
  value: string;
  members: string[];
}

export interface Graph {
  nodes: Node[];
  hubs: Hub[];
  edges: Edge[];
}
