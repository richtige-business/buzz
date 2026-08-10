import { X } from "lucide-react";
import { useEffect, useState } from "react";

import {
  derive,
  type Graph,
  layout,
  type LayoutResult,
} from "@/features/brain/engine";
import { BrainGraph3D } from "@/features/brain/ui/BrainGraph3D";
import { BrainGraphFlow } from "@/features/brain/ui/BrainGraphFlow";
import { cn } from "@/shared/lib/cn";
import { vaultClient } from "../ipc/vaultClient";
import { vaultToFacetNodes } from "../lib/vaultToFacetNodes";
import type { DocCache } from "../store/docStore";
import type {
  Pane,
  PaneId,
  PaneView,
  WorkspaceState,
} from "../store/workspaceStore";
import { DocumentPane } from "./DocumentPane";
import { PaneViewSwitcher } from "./PaneViewSwitcher";

export type PaneAreaProps = {
  workspace: WorkspaceState;
  docs: DocCache;
  titles: ReadonlyMap<number, string>;
  onOpen: (docId: number) => void;
  /**
   * A node in the graph view resolved to a real document — pass its
   * vault-relative path up alongside the `DocId` so the caller can reveal it
   * in the sidebar tree. Optional: the graph is the only pane view that has
   * a `relPath` to offer (see `resolveGraphNodeVaultPath.ts`'s doc comment
   * for why nothing else in the pane collects one for free).
   */
  onRevealDocument?: (relPath: string, docId: number) => void;
  onFocusTab: (docId: number) => void;
  onCloseTab: (docId: number) => void;
  onViewChange: (paneId: PaneId, view: PaneView) => void;
  /**
   * Vault filesystem-watcher liveness, surfaced in every pane header — the
   * one signal that tells the user their Brain may be silently going stale.
   * Vault-wide (from `useVaultSession`), not per pane; every pane shows the
   * same value so the signal stays visible regardless of split layout.
   */
  watching: boolean;
  indexing: boolean;
};

/**
 * The pane's laid-out facet graph, plus a lookup back to each node's
 * `DocId` and vault-relative path (the latter only for reveal — see
 * `onRevealDocument` above).
 */
type PaneGraphData = {
  graph: Graph;
  layout: LayoutResult;
  docByNodeId: ReadonlyMap<string, number>;
  relPathByDocId: ReadonlyMap<number, string>;
};

/** Node ids are the vault-relative path with the `.md` suffix stripped — see
 * `vaultToFacetNodes.ts`'s `idFromRelPath`. Mirrored here to key the lookup
 * back to a `DocId` without exporting that private helper. */
function nodeIdFromRelPath(relPath: string): string {
  return relPath.replace(/\.md$/i, "");
}

/**
 * The graph view of a pane: fetches the vault's identities/tags/links (never
 * bodies), derives the facet graph, lays it out, and renders it with the 2D
 * or 3D renderer. A click on a real node (not a hub) opens its document.
 */
function PaneGraph({
  view,
  onOpen,
  onReveal,
}: {
  view: "graph2d" | "graph3d";
  onOpen: (docId: number) => void;
  onReveal?: (relPath: string, docId: number) => void;
}) {
  const [data, setData] = useState<PaneGraphData | "loading" | "error">(
    "loading",
  );

  useEffect(() => {
    let disposed = false;
    setData("loading");
    void vaultClient
      .graphNodes()
      .then((rows) => {
        if (disposed) return;
        const nodes = vaultToFacetNodes(rows);
        const graph = derive(nodes);
        setData({
          graph,
          layout: layout(graph),
          docByNodeId: new Map(
            rows.map((row) => [nodeIdFromRelPath(row.relPath), row.docId]),
          ),
          relPathByDocId: new Map(rows.map((row) => [row.docId, row.relPath])),
        });
      })
      .catch(() => {
        if (!disposed) setData("error");
      });
    return () => {
      disposed = true;
    };
  }, []);

  if (data === "loading") {
    return (
      <p className="p-6 text-muted-foreground text-sm">Loading graph…</p>
    );
  }
  if (data === "error") {
    return (
      <p className="p-6 text-muted-foreground text-sm">
        Could not load the graph.
      </p>
    );
  }

  const onNodeSelect = (nodeId: string) => {
    const docId = data.docByNodeId.get(nodeId);
    if (docId === undefined) return;
    onOpen(docId);
    const relPath = data.relPathByDocId.get(docId);
    if (relPath) onReveal?.(relPath, docId);
  };

  return view === "graph2d" ? (
    <BrainGraphFlow
      data={{ graph: data.graph, layout: data.layout }}
      onNodeSelect={onNodeSelect}
    />
  ) : (
    <BrainGraph3D
      data={{ graph: data.graph, layout: data.layout }}
      onNodeSelect={onNodeSelect}
    />
  );
}

function TabStrip({
  pane,
  titles,
  onFocusTab,
  onCloseTab,
}: {
  pane: Pane;
  titles: ReadonlyMap<number, string>;
  onFocusTab: (docId: number) => void;
  onCloseTab: (docId: number) => void;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto px-1">
      {pane.tabs.map((docId) => (
        <div
          key={docId}
          className={cn(
            "flex items-center gap-1 rounded-t-md px-2 py-1 text-xs",
            pane.activeTab === docId
              ? "bg-accent text-accent-foreground"
              : "text-muted-foreground",
          )}
        >
          <button
            type="button"
            className="max-w-40 truncate"
            onClick={() => onFocusTab(docId)}
          >
            {titles.get(docId) ?? "Untitled"}
          </button>
          <button
            type="button"
            aria-label="Close tab"
            onClick={() => onCloseTab(docId)}
          >
            <X aria-hidden className="size-3" />
          </button>
        </div>
      ))}
    </div>
  );
}

/**
 * Vault filesystem-watcher liveness, shown in every pane header. Renders
 * nothing when the vault is watching and not indexing — the common case —
 * so the badge only draws attention when there's something to say.
 */
function VaultStatusBadge({
  watching,
  indexing,
}: {
  watching: boolean;
  indexing: boolean;
}) {
  if (indexing) {
    return (
      <span
        data-testid="cortex-vault-status"
        className="shrink-0 px-2 text-2xs text-muted-foreground"
      >
        Indexing…
      </span>
    );
  }
  if (!watching) {
    return (
      <span
        data-testid="cortex-vault-status"
        className="shrink-0 px-2 text-2xs text-warning"
      >
        Not live
      </span>
    );
  }
  return null;
}

/**
 * Panes side by side. Only the active tab of each pane renders — inactive tabs
 * keep their identity in the store but hold no DOM (Obsidian's deferred views).
 */
export function PaneArea({
  workspace,
  docs,
  titles,
  onOpen,
  onRevealDocument,
  onFocusTab,
  onCloseTab,
  onViewChange,
  watching,
  indexing,
}: PaneAreaProps) {
  const panes = workspace.paneOrder
    .map((id) => workspace.panes[id])
    .filter(Boolean);
  const stacked = panes.some((pane) => pane.orientation === "horizontal");

  return (
    <div
      className={cn("flex h-full min-w-0", stacked ? "flex-col" : "flex-row")}
    >
      {panes.map((pane) => (
        <section
          key={pane.id}
          className={cn(
            "flex min-w-0 flex-1 flex-col border-border",
            pane.id !== workspace.paneOrder[0] &&
              (stacked ? "border-t" : "border-s"),
          )}
        >
          <div className="flex shrink-0 items-center border-border border-b">
            <TabStrip
              pane={pane}
              titles={titles}
              onFocusTab={onFocusTab}
              onCloseTab={onCloseTab}
            />
            <VaultStatusBadge watching={watching} indexing={indexing} />
            <div className="shrink-0 px-1">
              <PaneViewSwitcher
                view={pane.view}
                onChange={(view) => onViewChange(pane.id, view)}
              />
            </div>
          </div>
          <div className="min-h-0 flex-1">
            {pane.view === "graph2d" || pane.view === "graph3d" ? (
              <PaneGraph
                view={pane.view}
                onOpen={onOpen}
                onReveal={onRevealDocument}
              />
            ) : pane.activeTab === null ? (
              <p className="p-6 text-muted-foreground text-sm">
                No document open.
              </p>
            ) : (
              <DocumentPane
                docId={pane.activeTab}
                content={docs.entries.get(pane.activeTab) ?? null}
                onOpen={onOpen}
              />
            )}
          </div>
        </section>
      ))}
    </div>
  );
}
