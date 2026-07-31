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
import { useTheme } from "@/shared/theme/ThemeProvider";

// Source-faithful replacement used by the Big Brain shell. The legacy facet
// renderer below remains only until the route replacement task removes it.
export { BigBrainGraph as BigBrainGraphFlow } from "../port/BigBrainGraph";
export type { BigBrainGraphProps } from "../port/BigBrainGraph";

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

type FacetNodeData = {
  title: string;
  color: string;
  d: number;
  selected: boolean;
};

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
        boxShadow: data.selected
          ? `0 0 0 3px hsl(var(--background)), 0 0 0 5px hsl(var(--ring)), 0 0 ${data.d / 2}px ${data.color}88`
          : `0 0 ${data.d / 2}px ${data.color}66`,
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

export function buildBrainFlowNodes(
  data: BrainGraph,
  selectedNodeId?: string | null,
): RFNode<FacetNodeData>[] {
  const { graph, layout } = data;
  const kindOf = new Map(graph.nodes.map((node) => [node.id, node.kind]));
  const titleOf = new Map([
    ...graph.nodes.map((node) => [node.id, node.title] as const),
    ...graph.hubs.map(
      (hub) => [hub.id, `${hub.facetType}: ${hub.value}`] as const,
    ),
  ]);
  return layout.placed.map((placed) => {
    const kind = kindOf.get(placed.id);
    const title = titleOf.get(placed.id) ?? placed.id;
    const interactive = kind !== undefined;
    const diameter = Math.max(48, placed.r * NODE_SCALE);
    return {
      id: placed.id,
      type: "facet",
      position: {
        x: placed.x - diameter / 2,
        y: placed.y - diameter / 2,
      },
      data: {
        title,
        color: kind ? KIND_COLOR[kind] : HUB_COLOR,
        d: diameter,
        selected: placed.id === selectedNodeId,
      },
      draggable: false,
      selectable: false,
      focusable: interactive,
      ariaRole: interactive ? "button" : "img",
      ariaLabel: interactive ? `Open ${title}` : title,
    };
  });
}

export function buildBrainFlowEdges(data: BrainGraph): RFEdge[] {
  return data.graph.edges.map((edge) => ({
    id: `${edge.a}|${edge.b}|${edge.facetType}|${edge.value}`,
    source: edge.a,
    target: edge.b,
    style: {
      stroke: "hsl(var(--border))",
      strokeWidth: Math.min(3, edge.weight),
      opacity: 0.7,
    },
    ariaLabel: `${edge.facetType}: ${edge.value}`,
  }));
}

/**
 * Renders the laid-out facet graph with React Flow: nodes as coloured somas at
 * their computed positions, edges carrying their reason as a hover title. Pan,
 * wheel-zoom, minimap and controls come from React Flow.
 */
export function BrainGraphFlow({
  data,
  selectedNodeId,
  onNodeSelect,
}: {
  data: BrainGraph;
  selectedNodeId?: string | null;
  onNodeSelect?: (id: string) => void;
}) {
  const { isDark } = useTheme();

  const nodes = useMemo(
    () => buildBrainFlowNodes(data, selectedNodeId),
    [data, selectedNodeId],
  );
  const edges = useMemo(() => buildBrainFlowEdges(data), [data]);

  return (
    <div className="h-full w-full bg-background">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodeClick={(_, node) => {
          if (node.focusable) onNodeSelect?.(node.id);
        }}
        fitView
        fitViewOptions={{ padding: 0.12, minZoom: 0.2, maxZoom: 1 }}
        minZoom={0.2}
        maxZoom={6}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        nodesFocusable
        onlyRenderVisibleElements
        proOptions={{ hideAttribution: true }}
        colorMode={isDark ? "dark" : "light"}
      >
        <Background color="hsl(var(--border))" gap={24} />
        <MiniMap
          pannable
          zoomable
          nodeColor={(n) => (n.data as FacetNodeData).color}
          bgColor="hsl(var(--background))"
        />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
