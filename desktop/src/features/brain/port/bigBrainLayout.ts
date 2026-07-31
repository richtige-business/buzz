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

function isBrainHub(node: BigBrainGraphNode | undefined): boolean {
  return Boolean(node?.brain || node?.subBrain);
}

/**
 * Source-faithful Big Brain force layout.
 *
 * Brain-map links define the hierarchy, anchor links pull documents into their
 * owning Sub-Brain, and wiki links keep related neurons close. The expensive
 * simulation is bounded and cached by the immutable projected corpus.
 */
export function computeBigBrainLayout(corpus: BigBrainCorpus): BigBrainLayout {
  const cached = layoutCache.get(corpus);
  if (cached) return cached;

  const rawById = new Map(corpus.nodes.map((node) => [node.id, node]));
  const childrenOf = new Map<string, string[]>();
  for (const edge of corpus.edges) {
    if (edge.kind !== "brain-map" || edge.brainAnchor) continue;
    if (!isBrainHub(rawById.get(edge.target))) continue;
    const children = childrenOf.get(edge.source) ?? [];
    if (!children.includes(edge.target)) children.push(edge.target);
    childrenOf.set(edge.source, children);
  }

  const rootIds = corpus.nodes
    .filter((node) => node.brain)
    .map((node) => node.id);
  const seedCenters = new Map<string, { x: number; y: number }>();
  const leafCountCache = new Map<string, number>();
  const leafCount = (id: string): number => {
    const cachedCount = leafCountCache.get(id);
    if (cachedCount !== undefined) return cachedCount;
    const children = childrenOf.get(id) ?? [];
    const count =
      children.length === 0
        ? 1
        : children.reduce((total, childId) => total + leafCount(childId), 0);
    leafCountCache.set(id, count);
    return count;
  };
  const placeHierarchy = (
    id: string,
    depth: number,
    start: number,
    end: number,
  ) => {
    seedCenters.set(id, {
      x: ((start + end) / 2) * 460,
      y: depth * 460 + (depth % 2 === 0 ? 70 : 0),
    });
    const children = childrenOf.get(id) ?? [];
    if (children.length === 0) return;
    const totalLeaves = children.reduce(
      (total, childId) => total + leafCount(childId),
      0,
    );
    let cursor = start;
    for (const childId of children) {
      const span = ((end - start) * leafCount(childId)) / totalLeaves;
      placeHierarchy(childId, depth + 1, cursor, cursor + span);
      cursor += span;
    }
  };
  for (const rootId of rootIds) {
    seedCenters.set(rootId, { x: 0, y: 0 });
    const children = childrenOf.get(rootId) ?? [];
    const totalLeaves = children.reduce(
      (total, childId) => total + leafCount(childId),
      0,
    );
    let cursor = -totalLeaves / 2;
    for (const childId of children) {
      const width = leafCount(childId);
      placeHierarchy(childId, 1, cursor, cursor + width);
      cursor += width;
    }
  }

  const ownerOf = new Map<string, string>();
  for (const edge of corpus.edges) {
    if (edge.brainAnchor) ownerOf.set(edge.target, edge.source);
  }
  const simNodes: SimulationNode[] = corpus.nodes.map((node, index) => {
    const center = seedCenters.get(node.id) ??
      (ownerOf.get(node.id)
        ? seedCenters.get(ownerOf.get(node.id) ?? "")
        : undefined) ?? { x: 0, y: 0 };
    const neuronOffset = isBrainHub(node) ? 0 : 28 + (index % 7) * 11;
    const angle = index * Math.PI * (3 - Math.sqrt(5));
    return {
      ...node,
      x: center.x + Math.cos(angle) * neuronOffset,
      y: center.y + Math.sin(angle) * neuronOffset,
    };
  });
  const simById = new Map(simNodes.map((node) => [node.id, node]));
  const targetCenter = (node: SimulationNode) => {
    if (node.brain) return { x: 0, y: 0 };
    if (node.subBrain) return seedCenters.get(node.id) ?? { x: 0, y: 0 };
    const owner = ownerOf.get(node.id);
    const ownerNode = owner ? simById.get(owner) : undefined;
    return ownerNode
      ? { x: ownerNode.x ?? 0, y: ownerNode.y ?? 0 }
      : { x: 0, y: 0 };
  };
  for (const node of simNodes) {
    if (node.brain) {
      node.fx = 0;
      node.fy = 0;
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

  const collideRadius = (node: SimulationNode) =>
    BIG_BRAIN_NODE_HITBOX / 2 + 8 + Math.sqrt(Math.max(node.weight, 1)) * 9;
  const simulation = forceSimulation<SimulationNode, SimulationLink>(simNodes)
    .force(
      "link",
      forceLink<SimulationNode, SimulationLink>(simLinks)
        .id((node) => node.id)
        .distance((edge) => (edge.brainAnchor ? 95 : edge.brainMap ? 230 : 260))
        .strength((edge) =>
          edge.brainAnchor ? 0.88 : edge.brainMap ? 0.72 : 0.28,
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
        node.brain ? 0 : node.subBrain ? 0.42 : 0.5,
      ),
    )
    .force(
      "clusterY",
      forceY<SimulationNode>((node) => targetCenter(node).y).strength((node) =>
        node.brain ? 0 : node.subBrain ? 0.42 : 0.5,
      ),
    )
    .force("collide", forceCollide<SimulationNode>(collideRadius).strength(1))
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
      x: node.brain ? 0 : (node.x ?? 0),
      y: node.brain ? 0 : (node.y ?? 0),
    });
  }
  const layout = { nodes, edges: corpus.edges };
  layoutCache.set(corpus, layout);
  return layout;
}
