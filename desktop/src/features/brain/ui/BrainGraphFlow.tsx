import "@xyflow/react/dist/style.css";
import {
  Background,
  Controls,
  type Edge as RFEdge,
  Handle,
  MiniMap,
  type Node as RFNode,
  Position,
  ReactFlow,
} from "@xyflow/react";
import { useMemo } from "react";

import type { NodeKind } from "@/features/brain/engine";
import type { BrainGraph } from "@/features/brain/lib/buildBrainGraph";

/** Distinct hue per node kind. Colour marks kind; position marks meaning. */
const KIND_COLOR: Record<NodeKind, string> = {
  brand: "#e879f9",
  agent: "#22d3ee",
  knowledge: "#818cf8",
  memory: "#34d399",
  connector: "#fbbf24",
  capability: "#fb7185",
};

const HUB_COLOR = "#64748b";

/**
 * The layout emits small radii (~6px) relative to its ~108u node spacing, so a
 * raw fitView shrinks somas to dots. Scaling the rendered soma up restores the
 * chunky node-to-spacing ratio of the original visualizer.
 */
const NODE_SCALE = 6;

type FacetNodeData = { title: string; color: string; d: number };

/** A soma: a coloured disc sized by the layout radius. Handles are hidden — the
 * graph is a picture, not an editor. */
function FacetNode({ data }: { data: FacetNodeData }) {
  return (
    <div
      title={data.title}
      style={{
        width: data.d,
        height: data.d,
        borderRadius: "9999px",
        background: data.color,
        boxShadow: `0 0 ${data.d / 2}px ${data.color}66`,
      }}
    >
      <Handle
        type="target"
        position={Position.Top}
        style={{ opacity: 0 }}
        isConnectable={false}
      />
      <Handle
        type="source"
        position={Position.Bottom}
        style={{ opacity: 0 }}
        isConnectable={false}
      />
    </div>
  );
}

const nodeTypes = { facet: FacetNode };

/**
 * Renders the laid-out facet graph with React Flow: nodes as coloured somas at
 * their computed positions, edges carrying their reason as a hover title. Pan,
 * wheel-zoom, minimap and controls come from React Flow.
 */
export function BrainGraphFlow({
  data,
  onNodeSelect,
}: {
  data: BrainGraph;
  onNodeSelect?: (id: string) => void;
}) {
  const { graph, layout } = data;

  const nodes = useMemo<RFNode<FacetNodeData>[]>(() => {
    const kindOf = new Map(graph.nodes.map((n) => [n.id, n.kind]));
    const titleOf = new Map(graph.nodes.map((n) => [n.id, n.title]));
    return layout.placed.map((p) => {
      const kind = kindOf.get(p.id);
      const d = p.r * NODE_SCALE;
      return {
        id: p.id,
        type: "facet",
        // Layout gives soma centres; React Flow positions top-left, so offset by
        // half the diameter to keep the soma centred on its point (edges align).
        position: { x: p.x - d / 2, y: p.y - d / 2 },
        data: {
          title: titleOf.get(p.id) ?? p.id,
          color: kind ? KIND_COLOR[kind] : HUB_COLOR,
          d,
        },
        draggable: false,
        selectable: false,
      };
    });
  }, [graph, layout]);

  const edges = useMemo<RFEdge[]>(
    () =>
      graph.edges.map((e) => ({
        id: `${e.a}|${e.b}|${e.facetType}|${e.value}`,
        source: e.a,
        target: e.b,
        style: {
          stroke: "#334155",
          strokeWidth: Math.min(3, e.weight),
          opacity: 0.5,
        },
        // Surfaces the reason on hover — every edge names the shared value.
        label: `${e.facetType}: ${e.value}`,
        labelShowBg: false,
      })),
    [graph],
  );

  return (
    <div className="h-full w-full bg-neutral-950">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodeClick={(_, node) => onNodeSelect?.(node.id)}
        fitView
        fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
        minZoom={0.05}
        maxZoom={6}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        onlyRenderVisibleElements
        proOptions={{ hideAttribution: true }}
        colorMode="dark"
      >
        <Background color="#1e293b" gap={24} />
        <MiniMap
          pannable
          zoomable
          nodeColor={(n) => (n.data as FacetNodeData).color}
        />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
