import { Rotate3D, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";

import type { NodeKind } from "@/features/brain/engine";
import type { BrainGraph } from "@/features/brain/lib/buildBrainGraph";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/cn";

const KIND_COLOR: Record<NodeKind, string> = {
  brand: "#d946ef",
  agent: "#06b6d4",
  knowledge: "#6366f1",
  memory: "#10b981",
  connector: "#f59e0b",
  capability: "#f43f5e",
};

export type ProjectedBrainNode = {
  id: string;
  title: string;
  color: string;
  radius: number;
  x: number;
  y: number;
  z: number;
};

function hashDepth(id: string): number {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) / 4294967295 - 0.5) * 1.4;
}

export function projectBrainGraph3D(
  data: BrainGraph,
  yaw: number,
  pitch: number,
): ProjectedBrainNode[] {
  const titleById = new Map(
    data.graph.nodes.map((node) => [node.id, node.title]),
  );
  const kindById = new Map(
    data.graph.nodes.map((node) => [node.id, node.kind]),
  );
  const width = Math.max(data.layout.width, 1);
  const height = Math.max(data.layout.height, 1);
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);

  return data.layout.placed.map((placed) => {
    const x0 = (placed.x / width - 0.5) * 2;
    const y0 = (placed.y / height - 0.5) * 2;
    const z0 = hashDepth(placed.id);
    const x1 = x0 * cosYaw + z0 * sinYaw;
    const z1 = -x0 * sinYaw + z0 * cosYaw;
    const y1 = y0 * cosPitch - z1 * sinPitch;
    const z2 = y0 * sinPitch + z1 * cosPitch;
    const perspective = 1 / Math.max(0.55, 1.15 + z2 * 0.24);
    const kind = kindById.get(placed.id);
    return {
      id: placed.id,
      title: titleById.get(placed.id) ?? placed.id,
      color: kind ? KIND_COLOR[kind] : "hsl(var(--muted-foreground))",
      radius: placed.r * perspective,
      x: 50 + x1 * perspective * 36,
      y: 50 + y1 * perspective * 36,
      z: z2,
    };
  });
}

export function BrainGraph3D({
  data,
  selectedNodeId,
  onNodeSelect,
}: {
  data: BrainGraph;
  selectedNodeId?: string | null;
  onNodeSelect: (nodeId: string) => void;
}) {
  const [yaw, setYaw] = useState(0.45);
  const [pitch, setPitch] = useState(-0.18);
  const projected = useMemo(
    () => projectBrainGraph3D(data, yaw, pitch),
    [data, yaw, pitch],
  );
  const byId = new Map(projected.map((node) => [node.id, node]));

  const orbit = (nextYaw: number, nextPitch: number) => {
    setYaw(nextYaw);
    setPitch(Math.max(-1.1, Math.min(1.1, nextPitch)));
  };

  return (
    <div
      role="application"
      className="relative h-full min-h-0 overflow-hidden bg-background"
      aria-label="Interactive 3D Cortex graph"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,hsl(var(--primary)/0.12),transparent_62%)]" />
      <svg
        className="pointer-events-none absolute inset-0 size-full"
        aria-hidden="true"
      >
        {data.graph.edges.map((edge) => {
          const source = byId.get(edge.a);
          const target = byId.get(edge.b);
          if (!source || !target) return null;
          return (
            <line
              key={`${edge.a}:${edge.b}:${edge.facetType}:${edge.value}`}
              x1={`${source.x}%`}
              y1={`${source.y}%`}
              x2={`${target.x}%`}
              y2={`${target.y}%`}
              stroke="hsl(var(--border))"
              strokeOpacity={0.7}
              strokeWidth={Math.min(3, Math.max(1, edge.weight))}
            >
              <title>{`${edge.facetType}: ${edge.value}`}</title>
            </line>
          );
        })}
      </svg>

      {projected
        .slice()
        .sort((left, right) => left.z - right.z)
        .map((node) => {
          const selected = node.id === selectedNodeId;
          const diameter = Math.max(1.25, node.radius * 0.24);
          return (
            <button
              key={node.id}
              type="button"
              aria-label={`Open ${node.title}`}
              data-selected={selected}
              className={cn(
                "absolute -translate-x-1/2 -translate-y-1/2 rounded-full border transition-transform hover:scale-125 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                selected
                  ? "border-foreground ring-2 ring-primary ring-offset-2 ring-offset-background"
                  : "border-background/70",
              )}
              style={{
                left: `${node.x}%`,
                top: `${node.y}%`,
                width: `${diameter}rem`,
                height: `${diameter}rem`,
                zIndex: Math.round((node.z + 2) * 100),
                backgroundColor: node.color,
                boxShadow: `0 0 ${diameter * 0.75}rem ${node.color}77`,
              }}
              title={node.title}
              onClick={() => onNodeSelect(node.id)}
            />
          );
        })}

      <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-lg border border-border bg-background/90 p-1 shadow-sm backdrop-blur">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Orbit brain left"
          onClick={() => orbit(yaw - 0.2, pitch)}
        >
          <Rotate3D />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Orbit brain right"
          onClick={() => orbit(yaw + 0.2, pitch)}
        >
          <Rotate3D className="-scale-x-100" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Reset brain orbit"
          onClick={() => orbit(0.45, -0.18)}
        >
          <RotateCcw />
        </Button>
      </div>
    </div>
  );
}
