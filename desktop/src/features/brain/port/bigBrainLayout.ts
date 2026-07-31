import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from "d3-force";

import type {
  BigBrainCorpus,
  BigBrainGraphEdge,
  BigBrainGraphNode,
} from "./bigBrainProjection.ts";

export const BIG_BRAIN_NODE_HITBOX = 88;

export type BigBrainLayoutNode = BigBrainGraphNode & {
  x: number;
  y: number;
};

export type BigBrainLayout = {
  nodes: ReadonlyMap<string, BigBrainLayoutNode>;
  edges: readonly BigBrainGraphEdge[];
};

interface SimulationNode extends SimulationNodeDatum {
  id: string;
  title: string;
  weight: number;
  path: string;
  vaultId: BigBrainGraphNode["vaultId"];
  moduleId: BigBrainGraphNode["moduleId"];
  unresolved?: boolean;
  brain?: boolean;
  subBrain?: boolean;
}

interface SimulationLink extends SimulationLinkDatum<SimulationNode> {
  id: string;
  unresolved?: boolean;
  brainMap: boolean;
  brainAnchor?: boolean;
}

const layoutCache = new WeakMap<BigBrainCorpus, BigBrainLayout>();

function isSubBrainNode(id: string): boolean {
  return id.startsWith("subbrain:");
}

function isVaultNode(id: string): boolean {
  return id.startsWith("brain:vault:");
}

/**
 * The original app co-locates its synthetic Cortex vault with Big Brain. Buzz
 * projects Cortex from native modules, so identify that same semantic hub by
 * title/path rather than by the legacy synthetic `sb-vault` id.
 */
function isCortexHub(node: BigBrainGraphNode): boolean {
  if (!node.subBrain || !isVaultNode(node.id)) return false;
  const title = node.title
    .toLocaleLowerCase()
    .replace(/\s+brain$/, "")
    .trim();
  const pathTail = node.path
    .replace(/^brain:\/\//, "")
    .split("/")
    .filter(Boolean)
    .at(-1)
    ?.toLocaleLowerCase();
  return (
    title === "cortex" || title === "personal cortex" || pathTail === "cortex"
  );
}

/** Exact port of Big Brain's recursive radial hierarchy and bounded force pass. */
export function computeBigBrainLayout(corpus: BigBrainCorpus): BigBrainLayout {
  const cached = layoutCache.get(corpus);
  if (cached) return cached;

  const rawById = new Map(corpus.nodes.map((node) => [node.id, node]));
  const centerIds = new Set(
    corpus.nodes
      .filter((node) => node.brain || isCortexHub(node))
      .map((node) => node.id),
  );

  const childrenOf = new Map<string, string[]>();
  for (const edge of corpus.edges) {
    if (edge.kind !== "brain-map" || edge.brainAnchor) continue;
    const targetIsRingable =
      isSubBrainNode(edge.target) ||
      (isVaultNode(edge.target) && !centerIds.has(edge.target));
    if (!targetIsRingable && !centerIds.has(edge.target)) continue;
    const children = childrenOf.get(edge.source) ?? [];
    if (!children.includes(edge.target)) children.push(edge.target);
    childrenOf.set(edge.source, children);
  }

  const topLevel: string[] = [];
  const visitedCenters = new Set<string>();
  const collectCenterChildren = (id: string) => {
    if (visitedCenters.has(id)) return;
    visitedCenters.add(id);
    for (const child of childrenOf.get(id) ?? []) {
      if (centerIds.has(child)) collectCenterChildren(child);
      else if (!topLevel.includes(child)) topLevel.push(child);
    }
  };
  for (const id of centerIds) collectCenterChildren(id);

  const subBrainCenters = new Map<string, { x: number; y: number }>();
  const place = (
    id: string,
    position: { x: number; y: number },
    outwardAngle: number,
    radius: number,
    span: number,
  ) => {
    subBrainCenters.set(id, position);
    const children = (childrenOf.get(id) ?? []).filter(
      (child) => isSubBrainNode(child) || isVaultNode(child),
    );
    if (children.length === 0) return;
    const childRadius = Math.max(240, radius * 0.55);
    children.forEach((child, index) => {
      const angle =
        children.length === 1
          ? outwardAngle
          : outwardAngle - span / 2 + ((index + 0.5) / children.length) * span;
      place(
        child,
        {
          x: position.x + Math.cos(angle) * childRadius,
          y: position.y + Math.sin(angle) * childRadius,
        },
        angle,
        childRadius,
        Math.min(span, Math.PI * 0.8),
      );
    });
  };
  const firstRingRadius = Math.max(620, topLevel.length * 160);
  topLevel.forEach((id, index) => {
    const angle =
      (index / Math.max(topLevel.length, 1)) * Math.PI * 2 - Math.PI / 2;
    place(
      id,
      {
        x: Math.cos(angle) * firstRingRadius,
        y: Math.sin(angle) * firstRingRadius,
      },
      angle,
      firstRingRadius,
      Math.PI * 0.6,
    );
  });

  const ownerOf = new Map<string, string>();
  for (const edge of corpus.edges) {
    if (edge.brainAnchor) ownerOf.set(edge.target, edge.source);
  }
  const targetCenter = (node: SimulationNode): { x: number; y: number } => {
    if (node.brain || centerIds.has(node.id)) return { x: 0, y: 0 };
    if (isSubBrainNode(node.id)) {
      return subBrainCenters.get(node.id) ?? { x: 0, y: 0 };
    }
    if (node.subBrain) {
      return subBrainCenters.get(node.id) ?? { x: 0, y: 0 };
    }
    const owner = ownerOf.get(node.id);
    if (owner && subBrainCenters.has(owner)) {
      return subBrainCenters.get(owner) ?? { x: 0, y: 0 };
    }
    return { x: 0, y: 0 };
  };

  const simNodes: SimulationNode[] = corpus.nodes.map((node) => ({ ...node }));
  for (const node of simNodes) {
    if (node.brain || centerIds.has(node.id)) {
      node.fx = 0;
      node.fy = 0;
    } else if (isSubBrainNode(node.id) || node.subBrain) {
      const center = subBrainCenters.get(node.id);
      if (center) {
        node.fx = center.x;
        node.fy = center.y;
      }
    }
  }

  const simLinks: SimulationLink[] = corpus.edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    unresolved: edge.unresolved,
    brainMap: edge.kind === "brain-map",
    brainAnchor: edge.brainAnchor,
  }));

  const simulation = forceSimulation<SimulationNode, SimulationLink>(simNodes)
    .force(
      "link",
      forceLink<SimulationNode, SimulationLink>(simLinks)
        .id((node) => node.id)
        .distance((edge) => (edge.brainAnchor ? 95 : edge.brainMap ? 230 : 260))
        .strength((edge) =>
          edge.brainAnchor ? 0.88 : edge.brainMap ? 0.12 : 0.28,
        ),
    )
    .force(
      "charge",
      forceManyBody<SimulationNode>().strength(-980).distanceMax(1500),
    )
    .force("center", forceCenter(0, 0))
    .force(
      "clusterX",
      forceX<SimulationNode>((node) => targetCenter(node).x).strength((node) =>
        node.brain || isSubBrainNode(node.id) ? 0 : node.subBrain ? 0.7 : 0.5,
      ),
    )
    .force(
      "clusterY",
      forceY<SimulationNode>((node) => targetCenter(node).y).strength((node) =>
        node.brain || isSubBrainNode(node.id) ? 0 : node.subBrain ? 0.7 : 0.5,
      ),
    )
    .force(
      "collide",
      forceCollide<SimulationNode>(
        (node) =>
          BIG_BRAIN_NODE_HITBOX / 2 +
          8 +
          Math.sqrt(Math.max(node.weight, 1)) * 9,
      ).strength(1),
    )
    .stop();

  const graphSize = simNodes.length + simLinks.length;
  const ticks =
    graphSize > 700
      ? 36
      : graphSize > 350
        ? 48
        : Math.min(
            90,
            Math.max(42, Math.ceil(Math.log(simNodes.length + 1) * 24)),
          );
  for (let index = 0; index < ticks; index += 1) simulation.tick();

  const collideRadius = (node: SimulationNode) =>
    BIG_BRAIN_NODE_HITBOX / 2 + 8 + Math.sqrt(Math.max(node.weight, 1)) * 9;
  const relax = forceSimulation<SimulationNode>(simNodes)
    .force(
      "collide",
      forceCollide<SimulationNode>(collideRadius).strength(1).iterations(4),
    )
    .stop();
  for (let index = 0; index < 120; index += 1) relax.tick();

  const nodes = new Map<string, BigBrainLayoutNode>();
  for (const node of simNodes) {
    const raw = rawById.get(node.id);
    if (!raw) continue;
    nodes.set(node.id, {
      ...raw,
      x: node.x ?? 0,
      y: node.y ?? 0,
    });
  }
  const layout = { nodes, edges: corpus.edges };
  layoutCache.set(corpus, layout);
  return layout;
}
