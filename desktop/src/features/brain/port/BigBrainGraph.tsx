import "@xyflow/react/dist/style.css";

import {
  Background,
  BaseEdge,
  Controls,
  type Edge as FlowEdge,
  type EdgeProps,
  Handle,
  type Node as FlowNode,
  type NodeProps,
  Position,
  ReactFlow,
  type ReactFlowInstance,
  useEdgesState,
  useNodesState,
} from "@xyflow/react";
import { Search } from "lucide-react";
import {
  createContext,
  type CSSProperties,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  BIG_BRAIN_NODE_HITBOX,
  computeBigBrainLayout,
  type BigBrainLayout,
} from "./bigBrainLayout.ts";
import type {
  BigBrainCorpus,
  BigBrainFile,
  BigBrainGraphNode,
} from "./bigBrainProjection.ts";
import {
  BigBrainPreviewPanel,
  buildBigBrainPreview,
} from "./bigBrainPreview.tsx";

export {
  buildBigBrainPreview,
  BIG_BRAIN_MARKDOWN_CLASS,
  resolveGraphWikiLink,
  wikiLinksToMarkdown,
} from "./bigBrainPreview.tsx";

export type BigBrainGraphProps = {
  corpus: BigBrainCorpus;
  selectedDocumentId?: string | null;
  previewNodeId?: string | null;
  hoverScopeId?: string | null;
  onDocumentSelect?: (id: string) => void;
  onDocumentPreview?: (id: string | null) => void;
  onHoverScope?: (scopeId: string | null) => void;
};

export type BigBrainFocusState = {
  focusedIds: ReadonlySet<string>;
  dimmedIds: ReadonlySet<string>;
  hoveredNodeId: string | null;
};

export type BigBrainNodeData = Record<string, unknown> & {
  title: string;
  radius: number;
  nodeColor: string;
  unresolved: boolean;
  important: boolean;
  brain: boolean;
  subBrain: boolean;
  showDendrites: boolean;
  labelVisible: true;
  dimmed: boolean;
  highlighted: boolean;
  hovered: boolean;
  selected: boolean;
  previewed: boolean;
  searchMatch: boolean;
};

export type BigBrainEdgeData = Record<string, unknown> & {
  path: string;
  highlighted: boolean;
  dimmed: boolean;
  unresolved: boolean;
  brainMap: boolean;
  brainAnchor: boolean;
  searchMatch: boolean;
};

type BigBrainFlowNode = FlowNode<BigBrainNodeData, "bigBrainWiki">;
type BigBrainFlowEdge = FlowEdge<BigBrainEdgeData, "bigBrainWiki">;

type RenderState = {
  previewDocumentId?: string | null;
  selectedDocumentId?: string | null;
  searchMatchIds?: ReadonlySet<string> | null;
};

const EMPTY_SET: ReadonlySet<string> = new Set<string>();
const EMPTY_FOCUS: BigBrainFocusState = {
  focusedIds: EMPTY_SET,
  dimmedIds: EMPTY_SET,
  hoveredNodeId: null,
};

type GraphRenderContextValue = {
  focus: BigBrainFocusState;
  selectedDocumentId: string | null;
  previewDocumentId: string | null;
  searchMatchIds: ReadonlySet<string> | null;
};

const GraphRenderContext = createContext<GraphRenderContextValue | null>(null);

function neighborsOf(corpus: BigBrainCorpus): Map<string, Set<string>> {
  const neighbors = new Map<string, Set<string>>();
  for (const edge of corpus.edges) {
    const source = neighbors.get(edge.source) ?? new Set<string>();
    source.add(edge.target);
    neighbors.set(edge.source, source);
    const target = neighbors.get(edge.target) ?? new Set<string>();
    target.add(edge.source);
    neighbors.set(edge.target, target);
  }
  return neighbors;
}

function owningHubIds(
  corpus: BigBrainCorpus,
  nodeIds: ReadonlySet<string>,
): Set<string> {
  const owners = new Set<string>();
  for (const edge of corpus.edges) {
    if (edge.brainAnchor && nodeIds.has(edge.target)) owners.add(edge.source);
  }
  return owners;
}

/** Map a graph node back to the projection scope shared with the sidebar. */
export function getBigBrainNodeScopeId(
  corpus: BigBrainCorpus,
  nodeId: string,
): string | null {
  const node = corpus.nodes.find((candidate) => candidate.id === nodeId);
  if (!node || node.brain) return null;
  if (node.id.startsWith("brain:vault:") && node.vaultId) {
    return (
      corpus.scopes.find(
        (scope) => scope.type === "vault" && scope.vaultId === node.vaultId,
      )?.id ?? null
    );
  }
  if (node.id.startsWith("subbrain:") && node.vaultId) {
    const prefix = `subbrain:${node.vaultId}:`;
    const folderPath = node.id.startsWith(prefix)
      ? node.id.slice(prefix.length)
      : null;
    return (
      corpus.scopes.find(
        (scope) =>
          scope.type === "folder" &&
          scope.vaultId === node.vaultId &&
          scope.folderPath === folderPath,
      )?.id ?? null
    );
  }
  return (
    corpus.scopes.find(
      (scope) => scope.type === "file" && scope.nodeIds.includes(nodeId),
    )?.id ?? null
  );
}

/** Reproduces Big Brain's node/scope/preview focus precedence. */
export function resolveBigBrainFocus(
  corpus: BigBrainCorpus,
  options: {
    hoveredNodeId?: string | null;
    hoverScopeId?: string | null;
    previewDocumentId?: string | null;
  } = {},
): BigBrainFocusState {
  const allIds = new Set(corpus.nodes.map((node) => node.id));
  const neighbors = neighborsOf(corpus);
  let focusedIds: Set<string> | null = null;

  if (options.hoveredNodeId && allIds.has(options.hoveredNodeId)) {
    const hovered = corpus.nodes.find(
      (node) => node.id === options.hoveredNodeId,
    );
    if (
      hovered?.brain ||
      (hovered?.subBrain && hovered.id.startsWith("brain:vault:"))
    ) {
      focusedIds = new Set(allIds);
    } else {
      focusedIds = new Set([options.hoveredNodeId]);
      for (const neighbor of neighbors.get(options.hoveredNodeId) ?? []) {
        focusedIds.add(neighbor);
      }
    }
  } else if (options.hoverScopeId) {
    const scope = corpus.scopes.find(
      (candidate) => candidate.id === options.hoverScopeId,
    );
    if (scope) {
      focusedIds = new Set(scope.nodeIds.filter((id) => allIds.has(id)));
      for (const owner of owningHubIds(corpus, focusedIds)) {
        focusedIds.add(owner);
      }
      if (scope.type === "vault") {
        for (const node of corpus.nodes) {
          if (node.brain || node.vaultId === scope.vaultId) {
            focusedIds.add(node.id);
          }
        }
      }
    }
  } else if (
    options.previewDocumentId &&
    allIds.has(options.previewDocumentId)
  ) {
    focusedIds = new Set([options.previewDocumentId]);
    for (const neighbor of neighbors.get(options.previewDocumentId) ?? []) {
      focusedIds.add(neighbor);
    }
  }

  if (!focusedIds || focusedIds.size === 0) {
    return {
      focusedIds: EMPTY_SET,
      dimmedIds: EMPTY_SET,
      hoveredNodeId: options.hoveredNodeId ?? null,
    };
  }
  const dimmedIds = new Set(
    corpus.nodes.map((node) => node.id).filter((id) => !focusedIds.has(id)),
  );
  return {
    focusedIds,
    dimmedIds,
    hoveredNodeId: options.hoveredNodeId ?? null,
  };
}

export type BigBrainSearchResult = Pick<
  BigBrainFile,
  "id" | "name" | "path" | "moduleTitle"
> & {
  snippet: string;
  whyMatched: readonly string[];
  neighborCount: number;
};

type BigBrainSearchChunk = {
  headingPath: readonly string[];
  text: string;
  score: number;
};

function searchTerms(query: string): string[] {
  return query
    .toLocaleLowerCase()
    .split(/\s+/)
    .map((term) => term.trim())
    .filter(Boolean);
}

/** Port of the original heading-aware chunking used by useWikiSearch. */
function searchChunks(
  file: BigBrainFile,
  terms: readonly string[],
): BigBrainSearchChunk[] {
  const lines = file.body.split("\n");
  const headingPath: string[] = [];
  const chunks: BigBrainSearchChunk[] = [];
  let section: string[] = [];
  let activePath = [file.name.replace(/\.md$/i, "")];
  const score = (text: string, path: readonly string[]) => {
    const lowered = text.toLocaleLowerCase();
    const headings = path.join(" ").toLocaleLowerCase();
    return terms.reduce(
      (total, term) =>
        total +
        (headings.includes(term) ? 2 : 0) +
        (lowered.includes(term) ? 1 : 0),
      0,
    );
  };
  const flush = () => {
    const text = section.join("\n").trim();
    if (!text) return;
    chunks.push({
      headingPath: activePath,
      text,
      score: score(text, activePath),
    });
    section = [];
  };

  for (const line of lines) {
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      flush();
      const level = heading[1]?.length ?? 1;
      headingPath.splice(level - 1);
      headingPath[level - 1] = heading[2]?.trim() ?? "";
      activePath = headingPath.filter(Boolean);
      section.push(line);
      continue;
    }
    section.push(line);
  }
  flush();
  return chunks;
}

function formatSearchSnippet(chunk: BigBrainSearchChunk | undefined): string {
  if (!chunk) return "No matching section found.";
  const heading =
    chunk.headingPath.length > 0 ? `${chunk.headingPath.join(" / ")}: ` : "";
  const text = chunk.text.replace(/\s+/g, " ").trim();
  return `${heading}${text.length > 170 ? `${text.slice(0, 170)}...` : text}`;
}

function wikiNeighborCounts(corpus: BigBrainCorpus): Map<string, number> {
  const neighbors = new Map<string, Set<string>>();
  for (const edge of corpus.edges) {
    if (edge.kind !== "wiki" || edge.unresolved) continue;
    const source = neighbors.get(edge.source) ?? new Set<string>();
    source.add(edge.target);
    neighbors.set(edge.source, source);
    const target = neighbors.get(edge.target) ?? new Set<string>();
    target.add(edge.source);
    neighbors.set(edge.target, target);
  }
  return new Map([...neighbors].map(([id, values]) => [id, values.size]));
}

/**
 * Source-faithful GraphSearchPanel data: heading snippets, human-readable match
 * reasons, and wiki-graph neighbour counts from the original useWikiSearch flow.
 */
export function searchBigBrainCorpus(
  corpus: BigBrainCorpus,
  query: string,
  limit = 20,
): BigBrainSearchResult[] {
  const needle = query.trim().toLocaleLowerCase();
  const terms = searchTerms(query);
  if (!needle || terms.length === 0) return [];
  const neighborCounts = wikiNeighborCounts(corpus);
  return corpus.files
    .flatMap((file) => {
      const title = file.name.replace(/\.md$/i, "").toLocaleLowerCase();
      const path = file.path.toLocaleLowerCase();
      const body = file.body.toLocaleLowerCase();
      const metadata = JSON.stringify(file.frontmatter).toLocaleLowerCase();
      const chunks = searchChunks(file, terms)
        .filter((chunk) => chunk.score > 0)
        .sort((left, right) => right.score - left.score);
      const matched = terms.every(
        (term) =>
          title.includes(term) ||
          path.includes(term) ||
          body.includes(term) ||
          metadata.includes(term),
      );
      if (!matched) return [];
      const whyMatched = new Set<string>();
      // Keep the original useWikiSearch presentation order: index match,
      // heading chunk, explicit field reason, then graph context.
      whyMatched.add("fulltext");
      if (chunks.length > 0) whyMatched.add("chunk");
      if (title.includes(needle)) whyMatched.add("title");
      if (path.includes(needle)) whyMatched.add("path");
      if (metadata.includes(needle)) whyMatched.add("property");
      const neighborCount = neighborCounts.get(file.id) ?? 0;
      if (neighborCount > 0) whyMatched.add("graph");
      return [
        {
          id: file.id,
          name: file.name,
          path: file.path,
          moduleTitle: file.moduleTitle,
          snippet: formatSearchSnippet(chunks[0]),
          whyMatched: [...whyMatched],
          neighborCount,
        },
      ];
    })
    .sort((left, right) => {
      const leftTitle = left.name.toLocaleLowerCase();
      const rightTitle = right.name.toLocaleLowerCase();
      const leftRank = leftTitle.startsWith(needle) ? 0 : 1;
      const rightRank = rightTitle.startsWith(needle) ? 0 : 1;
      return leftRank - rightRank || left.path.localeCompare(right.path);
    })
    .slice(0, limit);
}

function nodeThemeColor(node: BigBrainGraphNode): string {
  if (node.unresolved) return "hsl(var(--muted-foreground))";
  if (node.brain) return "hsl(var(--primary))";
  if (node.subBrain) return "hsl(var(--ring))";
  return "color-mix(in srgb, hsl(var(--primary)) 72%, hsl(var(--foreground)) 28%)";
}

export function createSynapsePath(
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number,
): string {
  const middleX = (sourceX + targetX) / 2;
  const middleY = (sourceY + targetY) / 2;
  const deltaX = targetX - sourceX;
  const deltaY = targetY - sourceY;
  const length = Math.hypot(deltaX, deltaY) || 1;
  const offset = Math.min(46, length * 0.16);
  const controlX = middleX - (deltaY / length) * offset;
  const controlY = middleY + (deltaX / length) * offset;
  return `M${sourceX},${sourceY} Q${controlX},${controlY} ${targetX},${targetY}`;
}

export function buildBigBrainFlowNodes(
  corpus: BigBrainCorpus,
  layout: BigBrainLayout,
  focus: BigBrainFocusState,
  state: RenderState = {},
): BigBrainFlowNode[] {
  return corpus.nodes.flatMap((node) => {
    const placed = layout.nodes.get(node.id);
    if (!placed) return [];
    const radius = node.brain
      ? 13
      : node.subBrain
        ? 11
        : Math.max(
            5,
            (node.unresolved ? 4 : 6) +
              Math.sqrt(Math.max(node.weight, 1)) * 3.2,
          );
    const searchMatch = state.searchMatchIds?.has(node.id) ?? false;
    const searchDim =
      Boolean(state.searchMatchIds?.size) &&
      !state.searchMatchIds?.has(node.id);
    return [
      {
        id: node.id,
        type: "bigBrainWiki",
        position: {
          x: placed.x - BIG_BRAIN_NODE_HITBOX / 2,
          y: placed.y - BIG_BRAIN_NODE_HITBOX / 2,
        },
        data: {
          title: node.title,
          radius,
          nodeColor: nodeThemeColor(node),
          unresolved: Boolean(node.unresolved),
          important: node.weight >= 2 || Boolean(node.brain || node.subBrain),
          brain: Boolean(node.brain),
          subBrain: Boolean(node.subBrain),
          showDendrites: !node.brain && !node.subBrain && !node.unresolved,
          labelVisible: true,
          dimmed: focus.dimmedIds.has(node.id) || searchDim,
          highlighted: focus.focusedIds.has(node.id),
          hovered: focus.hoveredNodeId === node.id,
          selected: state.selectedDocumentId === node.id,
          previewed: state.previewDocumentId === node.id,
          searchMatch,
        },
        draggable: !node.brain && !node.subBrain,
        selectable: false,
        focusable: !node.unresolved,
        ariaRole: node.unresolved ? "img" : "button",
        ariaLabel: node.unresolved ? node.title : `Open ${node.title}`,
      },
    ];
  });
}

export function buildBigBrainFlowEdges(
  corpus: BigBrainCorpus,
  layout: BigBrainLayout,
  focus: BigBrainFocusState,
  state: Pick<RenderState, "searchMatchIds"> = {},
): BigBrainFlowEdge[] {
  return corpus.edges.flatMap((edge) => {
    const source = layout.nodes.get(edge.source);
    const target = layout.nodes.get(edge.target);
    if (!source || !target) return [];
    const bothFocused =
      focus.focusedIds.has(edge.source) && focus.focusedIds.has(edge.target);
    const directlyConnected =
      focus.hoveredNodeId === edge.source ||
      focus.hoveredNodeId === edge.target;
    const highlighted = focus.hoveredNodeId
      ? bothFocused && directlyConnected
      : bothFocused;
    const searchActive =
      state.searchMatchIds !== null && state.searchMatchIds !== undefined;
    const searchMatch = Boolean(
      state.searchMatchIds?.has(edge.source) ||
        state.searchMatchIds?.has(edge.target),
    );
    return [
      {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: "bigBrainWiki",
        data: {
          path: createSynapsePath(source.x, source.y, target.x, target.y),
          highlighted,
          dimmed:
            (focus.focusedIds.size > 0 && !highlighted) ||
            (searchActive && !searchMatch),
          unresolved: Boolean(edge.unresolved),
          brainMap: edge.kind === "brain-map",
          brainAnchor: Boolean(edge.brainAnchor),
          searchMatch,
        },
      },
    ];
  });
}

const DENDRITE_ANGLES = [12, 58, 96, 142, 188, 236, 281, 326];

function BigBrainWikiNode({ id, data }: NodeProps<BigBrainFlowNode>) {
  const context = useContext(GraphRenderContext);
  const effectiveSearchMatch = context
    ? Boolean(context.searchMatchIds?.has(id))
    : data.searchMatch;
  const dimmed = context
    ? context.focus.dimmedIds.has(id) ||
      (Boolean(context.searchMatchIds?.size) && !effectiveSearchMatch)
    : data.dimmed;
  const highlighted = context
    ? context.focus.focusedIds.has(id)
    : data.highlighted;
  const hovered = context ? context.focus.hoveredNodeId === id : data.hovered;
  const selected = context ? context.selectedDocumentId === id : data.selected;
  const previewed = context ? context.previewDocumentId === id : data.previewed;
  const size = data.radius * 2;
  const center = BIG_BRAIN_NODE_HITBOX / 2;
  const style = {
    width: BIG_BRAIN_NODE_HITBOX,
    height: BIG_BRAIN_NODE_HITBOX,
    opacity: dimmed ? 0.18 : 1,
    "--big-brain-node": data.nodeColor,
  } as CSSProperties;
  const active = highlighted || hovered || previewed || effectiveSearchMatch;
  return (
    <div
      className="relative flex items-center justify-center transition-opacity"
      style={style}
      data-dimmed={dimmed || undefined}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!pointer-events-none !opacity-0"
        isConnectable={false}
      />
      <Handle
        type="source"
        position={Position.Bottom}
        className="!pointer-events-none !opacity-0"
        isConnectable={false}
      />
      {data.showDendrites ? (
        <svg
          className="pointer-events-none absolute inset-0 overflow-visible"
          width={BIG_BRAIN_NODE_HITBOX}
          height={BIG_BRAIN_NODE_HITBOX}
          aria-hidden="true"
        >
          {DENDRITE_ANGLES.map((degrees, index) => {
            const radians = (degrees * Math.PI) / 180;
            const inner = data.radius * 0.55;
            const length = data.radius * (1.4 + (index % 3) * 0.35);
            return (
              <line
                key={degrees}
                x1={center + Math.cos(radians) * inner}
                y1={center + Math.sin(radians) * inner}
                x2={center + Math.cos(radians) * (inner + length)}
                y2={center + Math.sin(radians) * (inner + length)}
                stroke="var(--big-brain-node)"
                strokeWidth={1.3}
                strokeLinecap="round"
                opacity={active ? 0.95 : 0.45}
              />
            );
          })}
        </svg>
      ) : null}
      <div
        className="shrink-0 rounded-full border-2 transition-[filter,box-shadow]"
        style={{
          width: size,
          height: size,
          background: data.unresolved ? "transparent" : "var(--big-brain-node)",
          borderColor: data.unresolved
            ? "hsl(var(--muted-foreground))"
            : selected
              ? "hsl(var(--foreground))"
              : "transparent",
          filter: `drop-shadow(0 0 ${active ? 8 : 3}px var(--big-brain-node))`,
          boxShadow: previewed
            ? "0 0 0 4px hsl(var(--ring) / 0.2)"
            : effectiveSearchMatch
              ? "0 0 0 4px hsl(var(--primary) / 0.18)"
              : undefined,
        }}
      />
      <span
        className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-border/80 bg-background/95 px-2 py-0.5 text-xs font-semibold text-foreground shadow-sm"
        style={{
          transform: `translate(-50%, ${data.radius + 7}px)`,
        }}
      >
        {data.title}
      </span>
    </div>
  );
}

function BigBrainWikiEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
}: EdgeProps<BigBrainFlowEdge>) {
  const context = useContext(GraphRenderContext);
  const path = createSynapsePath(sourceX, sourceY, targetX, targetY);
  const bothFocused = Boolean(
    context?.focus.focusedIds.has(source) &&
      context.focus.focusedIds.has(target),
  );
  const directlyConnected =
    context?.focus.hoveredNodeId === source ||
    context?.focus.hoveredNodeId === target;
  const highlighted = context
    ? context.focus.hoveredNodeId
      ? bothFocused && directlyConnected
      : bothFocused
    : Boolean(data?.highlighted);
  const searchActive = context?.searchMatchIds !== null;
  const searchMatch = context
    ? Boolean(
        context.searchMatchIds?.has(source) ||
          context.searchMatchIds?.has(target),
      )
    : Boolean(data?.searchMatch);
  const dimmed = context
    ? (context.focus.focusedIds.size > 0 && !highlighted) ||
      (searchActive && !searchMatch)
    : Boolean(data?.dimmed);
  const stroke = data?.unresolved
    ? "hsl(var(--muted-foreground) / 0.32)"
    : highlighted
      ? "hsl(var(--primary) / 0.64)"
      : searchMatch
        ? "hsl(var(--primary) / 0.38)"
        : "hsl(var(--foreground) / 0.18)";
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{
          stroke,
          strokeWidth: highlighted ? 1.6 : searchMatch ? 1.2 : 1,
          opacity: dimmed ? 0.14 : 1,
          filter: highlighted
            ? "drop-shadow(0 0 3px hsl(var(--primary) / 0.62))"
            : undefined,
        }}
      />
      {highlighted ? (
        <path
          d={path}
          fill="none"
          stroke="hsl(var(--primary))"
          strokeWidth={2.6}
          strokeLinecap="round"
          strokeDasharray="7 1400"
          className="pointer-events-none"
          data-source={source}
          data-target={target}
        >
          <animate
            attributeName="stroke-dashoffset"
            from="1407"
            to="0"
            dur="1.1s"
            repeatCount="indefinite"
          />
        </path>
      ) : null}
    </>
  );
}

const nodeTypes = { bigBrainWiki: BigBrainWikiNode };
const edgeTypes = { bigBrainWiki: BigBrainWikiEdge };

export function BigBrainGraph({
  corpus,
  selectedDocumentId = null,
  previewNodeId: controlledPreviewNodeId,
  hoverScopeId = null,
  onDocumentSelect,
  onDocumentPreview,
  onHoverScope,
}: BigBrainGraphProps) {
  const layout = useMemo(() => computeBigBrainLayout(corpus), [corpus]);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [localPreviewNodeId, setLocalPreviewNodeId] = useState<string | null>(
    null,
  );
  const previewNodeId =
    controlledPreviewNodeId === undefined
      ? localPreviewNodeId
      : controlledPreviewNodeId;
  const [searchQuery, setSearchQuery] = useState("");
  const flow = useRef<ReactFlowInstance<
    BigBrainFlowNode,
    BigBrainFlowEdge
  > | null>(null);
  const results = useMemo(
    () => searchBigBrainCorpus(corpus, searchQuery),
    [corpus, searchQuery],
  );
  const searchMatchIds = useMemo(
    () =>
      searchQuery.trim() && results.length > 0
        ? new Set(results.map((result) => result.id))
        : null,
    [results, searchQuery],
  );
  const focus = useMemo(
    () =>
      resolveBigBrainFocus(corpus, {
        hoveredNodeId,
        hoverScopeId,
        previewDocumentId: previewNodeId,
      }),
    [corpus, hoveredNodeId, hoverScopeId, previewNodeId],
  );
  const baseNodes = useMemo(
    () => buildBigBrainFlowNodes(corpus, layout, EMPTY_FOCUS),
    [corpus, layout],
  );
  const baseEdges = useMemo(
    () => buildBigBrainFlowEdges(corpus, layout, EMPTY_FOCUS),
    [corpus, layout],
  );
  const [nodes, setNodes, onNodesChange] =
    useNodesState<BigBrainFlowNode>(baseNodes);
  const [edges, setEdges, onEdgesChange] =
    useEdgesState<BigBrainFlowEdge>(baseEdges);
  const graphRevision = useMemo(
    () =>
      `${corpus.nodes.map((node) => node.id).join("|")}::${corpus.edges
        .map((edge) => edge.id)
        .join("|")}`,
    [corpus.edges, corpus.nodes],
  );

  useEffect(() => setNodes(baseNodes), [baseNodes, setNodes]);
  useEffect(() => setEdges(baseEdges), [baseEdges, setEdges]);
  useEffect(() => {
    if (!graphRevision) return;
    const fit = () =>
      flow.current?.fitView({ padding: 0.15, maxZoom: 1, duration: 250 });
    const frame = requestAnimationFrame(() => requestAnimationFrame(fit));
    const timer = window.setTimeout(fit, 350);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [graphRevision]);

  const previewModel = useMemo(
    () => buildBigBrainPreview(corpus, previewNodeId),
    [corpus, previewNodeId],
  );
  const preview = useCallback(
    (id: string | null) => {
      if (controlledPreviewNodeId === undefined) setLocalPreviewNodeId(id);
      onDocumentPreview?.(id);
    },
    [controlledPreviewNodeId, onDocumentPreview],
  );
  const renderContext = useMemo<GraphRenderContextValue>(
    () => ({
      focus,
      selectedDocumentId,
      previewDocumentId: previewNodeId,
      searchMatchIds,
    }),
    [focus, previewNodeId, searchMatchIds, selectedDocumentId],
  );

  return (
    <GraphRenderContext.Provider value={renderContext}>
      <div className="relative h-full w-full overflow-hidden bg-muted/20">
        <div className="absolute left-4 top-4 z-20 w-[min(22.5rem,calc(100%-2rem))]">
          <label className="flex items-center gap-2 rounded-xl border border-border bg-background/95 px-3 py-2 text-muted-foreground shadow-lg backdrop-blur">
            <Search className="size-4 shrink-0" />
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
              placeholder="Search keywords..."
              aria-label="Search Big Brain"
            />
          </label>
          {searchQuery.trim() ? (
            <div className="mt-2 max-h-80 overflow-auto rounded-xl border border-border bg-background/95 p-2 shadow-xl backdrop-blur">
              <p className="px-2 pb-2 text-xs text-muted-foreground">
                {results.length === 0
                  ? "No matches"
                  : `${results.length} matches`}
              </p>
              {results.map((result) => (
                <button
                  key={result.id}
                  type="button"
                  className="grid w-full gap-0.5 rounded-lg px-2 py-2 text-left hover:bg-muted"
                  onClick={() => preview(result.id)}
                >
                  <strong className="truncate text-sm text-foreground">
                    {result.name.replace(/\.md$/i, "")}
                  </strong>
                  <span className="truncate font-mono text-xs text-muted-foreground">
                    {result.moduleTitle} / {result.path}
                  </span>
                  <small className="line-clamp-2 text-xs text-muted-foreground">
                    {result.snippet}
                  </small>
                  <em className="truncate text-xs not-italic text-muted-foreground">
                    {result.whyMatched.slice(0, 4).join(" · ")}
                    {result.neighborCount > 0
                      ? ` · ${result.neighborCount} neighbors`
                      : ""}
                  </em>
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onInit={(instance) => {
            flow.current = instance;
            instance.fitView({ padding: 0.3, maxZoom: 0.9 });
          }}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeMouseEnter={(_, node) => {
            setHoveredNodeId(node.id);
            onHoverScope?.(getBigBrainNodeScopeId(corpus, node.id));
          }}
          onNodeMouseLeave={() => {
            setHoveredNodeId(null);
            onHoverScope?.(null);
          }}
          onNodeClick={(_, node) => {
            if (node.id.startsWith("unresolved:")) return;
            preview(node.id);
          }}
          onNodeDoubleClick={(_, node) => {
            if (corpus.files.some((file) => file.id === node.id)) {
              onDocumentSelect?.(node.id);
            }
          }}
          onPaneClick={() => {
            setHoveredNodeId(null);
            setSearchQuery("");
            preview(null);
          }}
          minZoom={0.05}
          maxZoom={6}
          nodesDraggable
          panOnDrag
          zoomOnScroll
          panOnScroll={false}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={32} color="hsl(var(--border) / 0.55)" />
          <Controls showInteractive={false} />
        </ReactFlow>
        {previewModel ? (
          <BigBrainPreviewPanel
            preview={previewModel}
            corpus={corpus}
            onClose={() => preview(null)}
            onPreview={(id) => preview(id)}
            onOpenDocument={(id) => onDocumentSelect?.(id)}
          />
        ) : null}
      </div>
    </GraphRenderContext.Provider>
  );
}
