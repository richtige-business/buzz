import type { Edge, FacetType, Graph, Hub, Node } from "./types.ts";

/**
 * Edge derivation and hub promotion. Vendored from deins facet-graph (2026-07-28).
 * Spec: 2026-07-28-facet-graph-engine-design.md §5.
 *
 * An edge exists between A and B when a value on A's facet matches a value on B's facet
 * of the same type. Every edge carries the facet type and value that produced it —
 * an edge with no reason cannot exist.
 */

export interface DeriveOptions {
  /**
   * A value shared by MORE than this many nodes is promoted to its own node (§5.1).
   * At exactly the threshold the mesh stays pairwise.
   */
  hubThreshold?: number;
}

export const DEFAULT_HUB_THRESHOLD = 6;

/**
 * `topic` matches by cosine similarity over embeddings, which phase 1 does not have.
 * It is skipped rather than treated as an exact match: slug equality on a semantic
 * facet would silently fabricate high-confidence edges the spec reserves for
 * deterministic types.
 */
const EMBEDDING_FACETS: ReadonlySet<FacetType> = new Set(["topic"]);

function hubId(type: FacetType, value: string): string {
  return `hub:${type}:${value}`;
}

/** Index every (facetType, value) to the sorted ids of the nodes carrying it. */
function indexValues(
  nodes: readonly Node[],
): Map<string, { type: FacetType; value: string; members: string[] }> {
  const index = new Map<
    string,
    { type: FacetType; value: string; members: Set<string> }
  >();

  for (const node of nodes) {
    for (const facet of node.facets) {
      if (EMBEDDING_FACETS.has(facet.type)) continue;
      for (const { canonical } of facet.values) {
        const key = `${facet.type} ${canonical}`;
        let entry = index.get(key);
        if (!entry) {
          entry = { type: facet.type, value: canonical, members: new Set() };
          index.set(key, entry);
        }
        // A Set, so a value repeated within one node cannot pair the node with itself.
        entry.members.add(node.id);
      }
    }
  }

  return new Map(
    [...index].map(([key, entry]) => [
      key,
      {
        type: entry.type,
        value: entry.value,
        members: [...entry.members].sort(),
      },
    ]),
  );
}

function pairKey(a: string, b: string): string {
  return `${a} ${b}`;
}

export function derive(
  nodes: readonly Node[],
  options: DeriveOptions = {},
): Graph {
  const threshold = options.hubThreshold ?? DEFAULT_HUB_THRESHOLD;
  const index = indexValues(nodes);
  const nodeIds = new Set(nodes.map((n) => n.id));

  const hubs: Hub[] = [];
  const spokes: Edge[] = [];
  const direct: Omit<Edge, "weight">[] = [];
  // Counted over direct matches only: a hub-promoted value no longer joins the pair,
  // so letting it raise their weight would thicken a line it does not belong to.
  const sharedCount = new Map<string, number>();

  for (const { type, value, members } of [...index.values()].sort((x, y) =>
    x.type === y.type ? compare(x.value, y.value) : compare(x.type, y.type),
  )) {
    if (members.length < 2) continue;

    if (members.length > threshold) {
      // When the corpus already contains a node for this value, that node IS the hub.
      // Inventing a phantom beside it would put two things called "deins" in the
      // picture, unconnected — and would rob the real node of the gravity it earned.
      const absorbing = nodeIds.has(value) ? value : null;
      const id = absorbing ?? hubId(type, value);

      if (!absorbing) hubs.push({ id, facetType: type, value, members });

      for (const member of members) {
        if (member === absorbing) continue;
        spokes.push({
          a: member,
          b: id,
          facetType: type,
          value,
          weight: 1,
          confidence: 1,
        });
      }
      continue;
    }

    // `entries()` yields a defined `a`, so only the inner index needs a guard.
    // Both were non-null assertions; the loop bounds make them unreachable,
    // but `slice()`-ing the tail instead would allocate on every outer step.
    for (const [i, a] of members.entries()) {
      for (let j = i + 1; j < members.length; j += 1) {
        const b = members[j];
        if (b === undefined) continue;
        direct.push({ a, b, facetType: type, value, confidence: 1 });
        const key = pairKey(a, b);
        sharedCount.set(key, (sharedCount.get(key) ?? 0) + 1);
      }
    }
  }

  const edges: Edge[] = [
    ...direct.map((edge) => ({
      ...edge,
      weight: sharedCount.get(pairKey(edge.a, edge.b)) ?? 1,
    })),
    ...spokes,
  ];

  // Deterministic order, so a corpus always yields the same graph and the guided
  // camera path can be authored against it (§7).
  edges.sort(
    (x, y) =>
      compare(x.a, y.a) ||
      compare(x.b, y.b) ||
      compare(x.facetType, y.facetType) ||
      compare(x.value, y.value),
  );

  return { nodes: [...nodes], hubs, edges };
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
