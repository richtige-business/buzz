import type { Graph, NodeKind } from "./types.ts";

/**
 * Deterministic graph-aware radial layout.
 *
 * Edges follow meaning; position follows edges. Kind determines colour, never
 * position — kind clusters may emerge, but they are a finding about the corpus
 * rather than a decoration imposed on it.
 *
 * Non-overlap is the guaranteed property. Traversal order keeps strongly linked
 * nodes near one another while concentric rings avoid the old O(N²) force pass.
 */

/** Carried forward from the original prototype's placement constraint. */
export const MIN_SEPARATION = 108;

const RADIUS: Record<NodeKind, number> = {
  brand: 10.5,
  agent: 6.4,
  knowledge: 6.4,
  memory: 6.4,
  connector: 6.4,
  capability: 6.4,
};

/** Hubs are connective tissue, not content, so they sit smaller than any node. */
const HUB_RADIUS = 4.2;

const MARGIN = 60;

export interface LayoutOptions {
  seed?: number;
}

export interface Placed {
  id: string;
  x: number;
  y: number;
  r: number;
}

export interface LayoutResult {
  placed: Placed[];
  width: number;
  height: number;
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Graph-aware traversal order. High-degree connective nodes start components;
 * strongly linked neighbours then stay adjacent in the radial placement order.
 * This preserves the semantic signal of the old force pass without its 600
 * all-pairs iterations.
 */
function traversalOrder(graph: Graph, ids: ReadonlySet<string>): string[] {
  const adjacency = new Map<string, Map<string, number>>();
  for (const id of ids) adjacency.set(id, new Map());
  for (const edge of graph.edges) {
    if (!ids.has(edge.a) || !ids.has(edge.b)) continue;
    const fromA = adjacency.get(edge.a);
    const fromB = adjacency.get(edge.b);
    if (!fromA || !fromB) continue;
    fromA.set(edge.b, (fromA.get(edge.b) ?? 0) + edge.weight);
    fromB.set(edge.a, (fromB.get(edge.a) ?? 0) + edge.weight);
  }

  const degree = (id: string) => adjacency.get(id)?.size ?? 0;
  const roots = [...ids].sort(
    (left, right) => degree(right) - degree(left) || compare(left, right),
  );
  const seen = new Set<string>();
  const ordered: string[] = [];

  for (const root of roots) {
    if (seen.has(root)) continue;
    seen.add(root);
    const queue = [root];
    for (let index = 0; index < queue.length; index += 1) {
      const id = queue[index];
      if (!id) continue;
      ordered.push(id);
      const neighbours = [...(adjacency.get(id) ?? [])]
        .filter(([neighbour]) => !seen.has(neighbour))
        .sort(
          ([left, leftWeight], [right, rightWeight]) =>
            rightWeight - leftWeight ||
            degree(right) - degree(left) ||
            compare(left, right),
        );
      for (const [neighbour] of neighbours) {
        if (seen.has(neighbour)) continue;
        seen.add(neighbour);
        queue.push(neighbour);
      }
    }
  }
  return ordered;
}

export function layout(
  graph: Graph,
  options: LayoutOptions = {},
): LayoutResult {
  // Sorted identities keep the arrangement independent of source arrival order.
  const entries: { id: string; r: number }[] = [
    ...graph.nodes.map((n) => ({ id: n.id, r: RADIUS[n.kind] })),
    ...graph.hubs.map((h) => ({ id: h.id, r: HUB_RADIUS })),
  ].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  if (entries.length === 0) return { placed: [], width: 0, height: 0 };
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const order = traversalOrder(graph, new Set(byId.keys()));
  const bodies: Array<{ id: string; r: number; x: number; y: number }> = [];
  const seedAngle = ((options.seed ?? 20260728) % 360) * (Math.PI / 180);

  const centreId = order.shift();
  const centre = centreId ? byId.get(centreId) : undefined;
  if (!centre) return { placed: [], width: 0, height: 0 };
  bodies.push({ ...centre, x: 0, y: 0 });

  let ring = 1;
  let cursor = 0;
  while (cursor < order.length) {
    const radius = ring * MIN_SEPARATION;
    const maxOnRing = Math.max(
      1,
      Math.floor(
        Math.PI / Math.asin(Math.min(1, MIN_SEPARATION / (2 * radius))),
      ),
    );
    const count = Math.min(maxOnRing, order.length - cursor);
    const offset = seedAngle + ring * 2.399963229728653;
    for (let index = 0; index < count; index += 1) {
      const id = order[cursor + index];
      const entry = id ? byId.get(id) : undefined;
      if (!entry) continue;
      const angle = offset + (index / count) * Math.PI * 2;
      bodies.push({
        ...entry,
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
      });
    }
    cursor += count;
    ring += 1;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of bodies) {
    minX = Math.min(minX, b.x - b.r);
    minY = Math.min(minY, b.y - b.r);
    maxX = Math.max(maxX, b.x + b.r);
    maxY = Math.max(maxY, b.y + b.r);
  }

  return {
    placed: bodies.map((b) => ({
      id: b.id,
      x: b.x - minX + MARGIN,
      y: b.y - minY + MARGIN,
      r: b.r,
    })),
    width: maxX - minX + MARGIN * 2,
    height: maxY - minY + MARGIN * 2,
  };
}
