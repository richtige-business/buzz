import type { Graph, NodeKind } from "./types.ts";

/**
 * Force-directed layout. Vendored from deins facet-graph (2026-07-28).
 * Spec: 2026-07-28-facet-graph-engine-design.md §7.
 *
 * Edges follow meaning; position follows edges. Kind determines colour, never
 * position — kind clusters may emerge, but they are a finding about the corpus
 * rather than a decoration imposed on it.
 *
 * Non-overlap is the ONLY guaranteed property. Overlapping somas are a legibility
 * bug: a detail card covering the next node, or colliding labels.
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

const STEPS = 600;
const REPULSION = 34_000;
const ATTRACTION = 0.0016;
const CENTRING = 0.0009;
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

/** Mulberry32 — small, fast, and identical on every machine. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Body {
  id: string;
  r: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/**
 * Pushes overlapping pairs apart until none remain. The force pass alone only
 * *tends* toward separation; the guarantee has to be enforced, so this runs after
 * it and repeats until clean or the cap is hit.
 */
function separate(bodies: Body[]): void {
  const PASSES = 240;
  for (let pass = 0; pass < PASSES; pass += 1) {
    let worst = 0;
    for (let i = 0; i < bodies.length; i += 1) {
      for (let j = i + 1; j < bodies.length; j += 1) {
        const a = bodies[i]!;
        const b = bodies[j]!;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d >= MIN_SEPARATION) continue;

        // Exactly coincident bodies have no direction to separate along. Derive one
        // from their index so the choice stays deterministic.
        if (d < 1e-9) {
          const angle = ((i * 97 + j * 43) % 360) * (Math.PI / 180);
          dx = Math.cos(angle);
          dy = Math.sin(angle);
          d = 1;
        }

        const push = (MIN_SEPARATION - d) / 2 + 1e-7;
        const ux = dx / d;
        const uy = dy / d;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
        worst = Math.max(worst, MIN_SEPARATION - d);
      }
    }
    if (worst === 0) return;
  }
}

export function layout(
  graph: Graph,
  options: LayoutOptions = {},
): LayoutResult {
  const random = rng(options.seed ?? 20260728);

  // Sorted, so the arrangement does not depend on the order nodes arrived in.
  const entries: { id: string; r: number }[] = [
    ...graph.nodes.map((n) => ({ id: n.id, r: RADIUS[n.kind] })),
    ...graph.hubs.map((h) => ({ id: h.id, r: HUB_RADIUS })),
  ].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  if (entries.length === 0) return { placed: [], width: 0, height: 0 };

  // Seed on a spiral rather than uniformly at random: a random cloud needs many more
  // steps to untangle, and the extra steps are where determinism gets expensive.
  const spread = MIN_SEPARATION * Math.sqrt(entries.length);
  const bodies: Body[] = entries.map((e, i) => {
    const angle = i * 2.399963229728653; // golden angle
    const radius = spread * Math.sqrt((i + 0.5) / entries.length);
    return {
      id: e.id,
      r: e.r,
      x: Math.cos(angle) * radius + (random() - 0.5) * 2,
      y: Math.sin(angle) * radius + (random() - 0.5) * 2,
      vx: 0,
      vy: 0,
    };
  });

  const index = new Map(bodies.map((b, i) => [b.id, i]));
  const links = graph.edges
    .map((e) => ({ a: index.get(e.a), b: index.get(e.b), w: e.weight }))
    .filter(
      (l): l is { a: number; b: number; w: number } =>
        l.a !== undefined && l.b !== undefined,
    );

  for (let step = 0; step < STEPS; step += 1) {
    const cooling = 1 - step / STEPS;

    for (let i = 0; i < bodies.length; i += 1) {
      for (let j = i + 1; j < bodies.length; j += 1) {
        const a = bodies[i]!;
        const b = bodies[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = Math.max(dx * dx + dy * dy, 1);
        const f = REPULSION / d2;
        const d = Math.sqrt(d2);
        const ux = (dx / d) * f;
        const uy = (dy / d) * f;
        a.vx -= ux;
        a.vy -= uy;
        b.vx += ux;
        b.vy += uy;
      }
    }

    for (const l of links) {
      const a = bodies[l.a]!;
      const b = bodies[l.b]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.max(Math.hypot(dx, dy), 1);
      // Scaled by weight: more shared values is a stronger reason to sit together.
      const f = (d - MIN_SEPARATION) * ATTRACTION * l.w;
      const ux = (dx / d) * f;
      const uy = (dy / d) * f;
      a.vx += ux;
      a.vy += uy;
      b.vx -= ux;
      b.vy -= uy;
    }

    for (const b of bodies) {
      b.vx -= b.x * CENTRING;
      b.vy -= b.y * CENTRING;
      b.x += b.vx * cooling;
      b.y += b.vy * cooling;
      b.vx *= 0.82;
      b.vy *= 0.82;
    }
  }

  separate(bodies);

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
