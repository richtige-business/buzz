import {
  type WheelEvent as ReactWheelEvent,
  useMemo,
  useRef,
  useState,
} from "react";

import type { BrainGraph } from "@/features/brain/lib/buildBrainGraph";
import type { NodeKind } from "@/features/brain/engine";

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

interface View {
  scale: number;
  tx: number;
  ty: number;
}

/**
 * Renders a laid-out facet graph as inline SVG (no external graph lib). Nodes are
 * circles at their computed positions, edges are lines that carry their reason as
 * a hover tooltip. Wheel zooms, drag pans.
 */
export function BrainGraphSvg({ data }: { data: BrainGraph }) {
  const { graph, layout } = data;
  const [view, setView] = useState<View>({ scale: 1, tx: 0, ty: 0 });
  const drag = useRef<{ x: number; y: number; tx: number; ty: number } | null>(
    null,
  );

  const pos = useMemo(() => {
    const map = new Map<string, { x: number; y: number; r: number }>();
    for (const p of layout.placed) map.set(p.id, p);
    return map;
  }, [layout]);

  const kindOf = useMemo(() => {
    const map = new Map<string, NodeKind>();
    for (const n of graph.nodes) map.set(n.id, n.kind);
    return map;
  }, [graph]);

  const titleOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of graph.nodes) map.set(n.id, n.title);
    return map;
  }, [graph]);

  function onWheel(e: ReactWheelEvent<SVGSVGElement>) {
    e.preventDefault();
    setView((v) => {
      const next = Math.min(
        8,
        Math.max(0.1, v.scale * (e.deltaY < 0 ? 1.1 : 1 / 1.1)),
      );
      return { ...v, scale: next };
    });
  }

  return (
    <svg
      className="h-full w-full bg-neutral-950"
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const start = drag.current;
        if (!start) return;
        setView((v) => ({
          ...v,
          tx: start.tx + (e.clientX - start.x),
          ty: start.ty + (e.clientY - start.y),
        }));
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onWheel={onWheel}
      role="img"
      aria-label="Cortex knowledge graph"
    >
      <g transform={`translate(${view.tx} ${view.ty}) scale(${view.scale})`}>
        {graph.edges.map((edge) => {
          const a = pos.get(edge.a);
          const b = pos.get(edge.b);
          if (!a || !b) return null;
          return (
            <line
              key={`${edge.a}|${edge.b}|${edge.facetType}|${edge.value}`}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="#334155"
              strokeWidth={Math.min(3, edge.weight)}
              strokeOpacity={0.5}
            >
              <title>{`${edge.facetType}: ${edge.value}`}</title>
            </line>
          );
        })}
        {layout.placed.map((p) => {
          const kind = kindOf.get(p.id);
          return (
            <circle
              key={p.id}
              cx={p.x}
              cy={p.y}
              r={p.r}
              fill={kind ? KIND_COLOR[kind] : HUB_COLOR}
              fillOpacity={0.9}
            >
              <title>{titleOf.get(p.id) ?? p.id}</title>
            </circle>
          );
        })}
      </g>
    </svg>
  );
}
