import { Brain, RefreshCw, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import type { CortexModule } from "@/features/brain/lib/cortexModule";
import { getCortexPath, setCortexPath } from "@/features/brain/lib/cortexPath";
import { createBrainCortexRuntime } from "@/features/brain/lib/cortexSources";
import { isEditableNode } from "@/features/brain/lib/editCortex";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { BrainDocumentPanel } from "./BrainDocumentPanel";
import { BrainGraph3D } from "./BrainGraph3D";
import { BrainGraphFlow } from "./BrainGraphFlow";
import { BrainGraphPreview } from "./BrainGraphPreview";
import { BrainNavigation } from "./BrainNavigation";
import { BrainSearch } from "./BrainSearch";
import { BrainViewSwitcher } from "./BrainViewSwitcher";
import {
  buildBrainComposition,
  buildScopedBrainComposition,
  changeBrainView,
  effectiveMountedModuleIds,
  initialMountedModuleIds,
  reconcileMountedModuleIds,
  toggleMountedModule,
  type BrainViewState,
} from "./brainViewState";
import { NodeEditorPanel } from "./NodeEditorPanel";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; modules: readonly CortexModule[] };

type ActiveCortexSource = {
  path: string;
  revision: number;
};

function createRuntime(source: ActiveCortexSource) {
  return createBrainCortexRuntime(source.path);
}

function BrainEmpty({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="grid h-full place-items-center px-6 text-center">
      <div>
        <Brain className="mx-auto size-8 text-muted-foreground/60" />
        <h2 className="mt-3 font-medium text-sm">{title}</h2>
        {detail && (
          <p className="mt-1 text-muted-foreground text-xs">{detail}</p>
        )}
      </div>
    </div>
  );
}

function BrainWorkspace({
  modules,
  vaultPath,
}: {
  modules: readonly CortexModule[];
  vaultPath: string;
}) {
  const [mountedIds, setMountedIds] = useState<Set<string>>(() =>
    initialMountedModuleIds(modules),
  );
  const [scopeModuleId, setScopeModuleId] = useState<string | null>(null);
  const [view, setView] = useState<BrainViewState>({
    mode: "graph",
    selectedDocumentId: null,
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);

  useEffect(() => {
    const validIds = new Set(modules.map((module) => module.id));
    setMountedIds((current) => reconcileMountedModuleIds(current, modules));
    setScopeModuleId((current) =>
      current && validIds.has(current) ? current : null,
    );
  }, [modules]);

  const effectiveMountedIds = useMemo(
    () => effectiveMountedModuleIds(modules, mountedIds),
    [modules, mountedIds],
  );
  const composition = useMemo(
    () => buildBrainComposition(modules, mountedIds),
    [modules, mountedIds],
  );
  const scopedComposition = useMemo(
    () => buildScopedBrainComposition(modules, mountedIds, scopeModuleId),
    [modules, mountedIds, scopeModuleId],
  );
  const selectedNode =
    composition.graph.nodes.find(
      (node) => node.id === view.selectedDocumentId,
    ) ?? null;
  const scopeModule =
    modules.find((module) => module.id === scopeModuleId) ?? null;

  useEffect(() => {
    if (view.selectedDocumentId && !selectedNode) {
      setView((current) => ({ ...current, selectedDocumentId: null }));
      setEditingNodeId(null);
    }
  }, [selectedNode, view.selectedDocumentId]);

  const selectDocument = (nodeId: string, mode = view.mode) => {
    setView({ mode, selectedDocumentId: nodeId });
  };

  const selectFromSearch = (nodeId: string) => {
    setScopeModuleId(null);
    selectDocument(nodeId);
    setSearchQuery("");
  };

  const openGraphNode = (nodeId: string) => {
    selectDocument(nodeId);
  };

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="flex w-72 shrink-0 flex-col border-border border-r bg-card/40">
        <div className="flex items-center justify-between border-border border-b px-3 py-2.5">
          <div>
            <h2 className="font-medium text-sm">Brains</h2>
            <p className="text-muted-foreground text-xs">
              {effectiveMountedIds.size} in composition
            </p>
          </div>
          {scopeModule && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Clear graph scope"
              onClick={() => setScopeModuleId(null)}
            >
              <X />
            </Button>
          )}
        </div>
        <BrainNavigation
          modules={modules}
          mountedIds={mountedIds}
          activeModuleId={scopeModuleId}
          selectedDocumentId={view.selectedDocumentId}
          onMountToggle={(moduleId) => {
            setMountedIds((current) => toggleMountedModule(current, moduleId));
            if (scopeModuleId === moduleId) setScopeModuleId(null);
          }}
          onModuleSelect={(moduleId) => {
            if (!effectiveMountedIds.has(moduleId)) return;
            setScopeModuleId(moduleId);
            setView((current) => changeBrainView(current, "graph"));
          }}
          onDocumentSelect={(nodeId) => selectDocument(nodeId, "document")}
        />
      </aside>

      <main className="relative flex min-w-0 flex-1 flex-col bg-background">
        <div className="relative z-20 flex items-center gap-3 border-border border-b bg-card/30 px-3 py-2">
          <BrainSearch
            nodes={composition.graph.nodes}
            query={searchQuery}
            onQueryChange={setSearchQuery}
            onSelect={selectFromSearch}
          />
          <BrainViewSwitcher
            mode={view.mode}
            onChange={(mode) =>
              setView((current) => changeBrainView(current, mode))
            }
          />
        </div>
        {scopeModule && view.mode !== "document" && (
          <div className="flex h-9 items-center gap-2 border-border border-b bg-muted/30 px-3 text-xs">
            <span className="text-muted-foreground">Graph scope</span>
            <strong className="truncate">{scopeModule.title}</strong>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="ml-auto"
              onClick={() => setScopeModuleId(null)}
            >
              Show all
            </Button>
          </div>
        )}

        <div className="relative min-h-0 flex-1">
          {view.mode === "document" ? (
            selectedNode ? (
              <BrainDocumentPanel
                node={selectedNode}
                nodes={composition.graph.nodes}
                editable={isEditableNode(selectedNode.id)}
                onEdit={() => setEditingNodeId(selectedNode.id)}
                onFocus={() => {
                  setScopeModuleId(null);
                  setView((current) => changeBrainView(current, "graph"));
                }}
                onWikiLinkSelect={(nodeId) =>
                  selectDocument(nodeId, "document")
                }
              />
            ) : (
              <BrainEmpty
                title="Select a Cortex document"
                detail="Choose a document in a Brain or search the active composition."
              />
            )
          ) : scopedComposition.graph.nodes.length === 0 ? (
            <BrainEmpty
              title="No graph nodes in this scope"
              detail="Mount a Brain with curated Markdown documents."
            />
          ) : (
            <div className="flex h-full min-h-0">
              <div className="min-w-0 flex-1">
                {view.mode === "graph" ? (
                  <BrainGraphFlow
                    data={scopedComposition}
                    selectedNodeId={view.selectedDocumentId}
                    onNodeSelect={openGraphNode}
                  />
                ) : (
                  <BrainGraph3D
                    data={scopedComposition}
                    selectedNodeId={view.selectedDocumentId}
                    onNodeSelect={openGraphNode}
                  />
                )}
              </div>
              {selectedNode && (
                <BrainGraphPreview
                  node={selectedNode}
                  nodes={composition.graph.nodes}
                  editable={isEditableNode(selectedNode.id)}
                  onClose={() =>
                    setView((current) => ({
                      ...current,
                      selectedDocumentId: null,
                    }))
                  }
                  onEdit={() => setEditingNodeId(selectedNode.id)}
                  onOpenDocument={() =>
                    setView((current) => changeBrainView(current, "document"))
                  }
                  onWikiLinkSelect={openGraphNode}
                />
              )}
            </div>
          )}

          {editingNodeId && (
            <div className="absolute inset-y-0 right-0 z-40 shadow-2xl">
              <NodeEditorPanel
                vaultPath={vaultPath}
                nodeId={editingNodeId}
                onClose={() => setEditingNodeId(null)}
              />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

/**
 * The Cortex Brain view: source-backed modules rendered through Buzz-native
 * navigation, document, search, 2D, and 3D surfaces.
 */
export function BrainScreen() {
  const [path, setPath] = useState(getCortexPath);
  const [activeSource, setActiveSource] = useState<ActiveCortexSource>(() => ({
    path: getCortexPath(),
    revision: 0,
  }));
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    const runtime = createRuntime(activeSource);
    let disposed = false;
    let unsubscribe: (() => void) | undefined;

    const showError = (error: unknown) => {
      if (disposed) return;
      setState({
        status: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    };
    const publish = (modules: readonly CortexModule[]) => {
      if (!disposed) setState({ status: "ready", modules });
    };

    setState({ status: "loading" });
    void (async () => {
      const modules = await runtime.load();
      if (disposed) return;
      publish(modules);
      const stop = await runtime.subscribe(publish, showError);
      if (disposed) stop();
      else unsubscribe = stop;
    })().catch(showError);

    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }, [activeSource]);

  const reload = () => {
    setCortexPath(path);
    setActiveSource((source) => ({
      path,
      revision: source.revision + 1,
    }));
  };

  const readyGraph = useMemo(
    () =>
      state.status === "ready"
        ? buildBrainComposition(
            state.modules,
            initialMountedModuleIds(state.modules),
          )
        : null,
    [state],
  );

  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      <header className="flex flex-wrap items-center gap-2 border-border border-b bg-card/50 px-4 py-2">
        <div className="mr-1 flex items-center gap-2">
          <Brain className="size-4 text-primary" />
          <h1 className="font-semibold text-base">Cortex</h1>
        </div>
        <Input
          className="h-8 min-w-48 flex-1"
          value={path}
          onChange={(event) => setPath(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && reload()}
          placeholder="Cortex vault path"
          aria-label="Cortex vault path"
        />
        <Button type="button" variant="outline" size="sm" onClick={reload}>
          <RefreshCw />
          Reload
        </Button>
        {state.status === "ready" && readyGraph && (
          <span className="whitespace-nowrap text-muted-foreground text-xs">
            {readyGraph.graph.nodes.length} nodes ·{" "}
            {readyGraph.graph.edges.length} edges
          </span>
        )}
      </header>

      {state.status === "loading" && (
        <BrainEmpty title="Reading the Cortex vault…" />
      )}
      {state.status === "error" && (
        <BrainEmpty title="Could not read the vault" detail={state.message} />
      )}
      {state.status === "ready" &&
        (state.modules.length === 0 ? (
          <BrainEmpty
            title="No Cortex modules found"
            detail="Choose a vault path and reload."
          />
        ) : (
          <BrainWorkspace
            modules={state.modules}
            vaultPath={activeSource.path}
          />
        ))}
    </div>
  );
}
