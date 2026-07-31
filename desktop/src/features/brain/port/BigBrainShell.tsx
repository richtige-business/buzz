import {
  Brain,
  Network,
  Pencil,
  RefreshCw,
  Search,
  Settings2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";

import {
  BigBrainGraph,
  getBigBrainNodeScopeId,
  resolveBigBrainFocus,
  searchBigBrainCorpus,
} from "./BigBrainGraph.tsx";
import {
  BigBrainDocument,
  type BigBrainDocumentMode,
} from "./BigBrainDocument";
import {
  BigBrainPreviewPanel,
  buildBigBrainPreview,
} from "./bigBrainPreview.tsx";
import type { BigBrainCorpus } from "./bigBrainProjection.ts";
import {
  BIG_BRAIN_SIDEBAR_ROOT_ID,
  BigBrainSidebar,
} from "./BigBrainSidebar.tsx";
import { BigBrainView3D } from "./BigBrainView3D";

export type BigBrainShellView = "editor" | "graph" | "brain";

export type BigBrainShellProps = {
  corpus: BigBrainCorpus;
  sourcePath: string;
  onSourceReload: (path: string) => void;
};

export type BigBrainShellInitialState = {
  view: BigBrainShellView;
  selectedDocumentId: string | null;
  previewNodeId: string | null;
};

export function createInitialBigBrainShellState(
  corpus: BigBrainCorpus,
): BigBrainShellInitialState {
  return {
    view: "graph",
    selectedDocumentId: corpus.files[0]?.id ?? null,
    previewNodeId: null,
  };
}

type BigBrainHeaderContext = {
  view: BigBrainShellView;
  selectedDocumentId: string | null;
  activeScopeId: string | null;
  previewNodeId: string | null;
};

function vaultIdForNode(corpus: BigBrainCorpus, nodeId: string): string | null {
  return (
    corpus.files.find((candidate) => candidate.id === nodeId)?.vaultId ??
    corpus.nodes.find((candidate) => candidate.id === nodeId)?.vaultId ??
    null
  );
}

/** Original `headerBrainTitle`: global graph, otherwise the active vault. */
export function resolveBigBrainHeaderTitle(
  corpus: BigBrainCorpus,
  context: BigBrainHeaderContext,
): string {
  if (context.view === "graph" && context.activeScopeId === null) {
    return "Big Brain";
  }
  if (context.previewNodeId === BIG_BRAIN_SIDEBAR_ROOT_ID) return "Big Brain";
  const activeScope = context.activeScopeId
    ? corpus.scopes.find((candidate) => candidate.id === context.activeScopeId)
    : null;
  const vaultId =
    (context.previewNodeId
      ? vaultIdForNode(corpus, context.previewNodeId)
      : null) ??
    activeScope?.vaultId ??
    (context.selectedDocumentId
      ? vaultIdForNode(corpus, context.selectedDocumentId)
      : null);
  if (!vaultId) return "Big Brain";
  const graphTitle = corpus.nodes.find(
    (candidate) => candidate.id === `brain:vault:${vaultId}`,
  )?.title;
  const moduleTitle = corpus.files.find(
    (candidate) => candidate.vaultId === vaultId,
  )?.moduleTitle;
  return (graphTitle ?? moduleTitle ?? "Big Brain").replace(/\s+Brain$/i, "");
}

const VIEW_OPTIONS = [
  { id: "editor", label: "Editor", icon: Pencil },
  { id: "graph", label: "Graph", icon: Network },
  { id: "brain", label: "Brain", icon: Brain },
] as const;

function EmptyDocument() {
  return (
    <div className="grid h-full place-items-center px-6 text-center">
      <div>
        <Brain className="mx-auto size-8 text-muted-foreground/60" />
        <h2 className="mt-3 font-medium text-sm">Select a Cortex document</h2>
        <p className="mt-1 max-w-sm text-muted-foreground text-xs">
          Choose a document from a Sub-Brain or search the Big Brain.
        </p>
      </div>
    </div>
  );
}

/**
 * The single interaction owner for the source-faithful Big Brain port.
 * Sidebar, 2D graph and anatomical 3D view share selection and hover state.
 */
export function BigBrainShell({
  corpus,
  sourcePath,
  onSourceReload,
}: BigBrainShellProps) {
  const initialState = createInitialBigBrainShellState(corpus);
  const [view, setView] = useState<BigBrainShellView>(initialState.view);
  const [documentMode, setDocumentMode] =
    useState<BigBrainDocumentMode>("read");
  const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(
    initialState.selectedDocumentId,
  );
  const [previewNodeId, setPreviewNodeId] = useState<string | null>(
    initialState.previewNodeId,
  );
  const [hoverScopeId, setHoverScopeId] = useState<string | null>(null);
  const [activeScopeId, setActiveScopeId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [sourceDraft, setSourceDraft] = useState(sourcePath);

  useEffect(() => setSourceDraft(sourcePath), [sourcePath]);

  const selectedFile = useMemo(
    () => corpus.files.find((file) => file.id === selectedDocumentId) ?? null,
    [corpus.files, selectedDocumentId],
  );
  const results = useMemo(
    () => searchBigBrainCorpus(corpus, searchQuery, 12),
    [corpus, searchQuery],
  );
  const effectiveHoverScope =
    hoverScopeId === BIG_BRAIN_SIDEBAR_ROOT_ID
      ? null
      : (hoverScopeId ?? activeScopeId);
  const focus = useMemo(
    () =>
      resolveBigBrainFocus(corpus, {
        hoverScopeId: effectiveHoverScope,
        previewDocumentId: previewNodeId,
      }),
    [corpus, effectiveHoverScope, previewNodeId],
  );
  const preview = useMemo(
    () => buildBigBrainPreview(corpus, previewNodeId),
    [corpus, previewNodeId],
  );
  const headerTitle = useMemo(
    () =>
      resolveBigBrainHeaderTitle(corpus, {
        view,
        selectedDocumentId,
        activeScopeId,
        previewNodeId,
      }),
    [activeScopeId, corpus, previewNodeId, selectedDocumentId, view],
  );

  useEffect(() => {
    if (
      selectedDocumentId &&
      !corpus.files.some((file) => file.id === selectedDocumentId)
    ) {
      setSelectedDocumentId(corpus.files[0]?.id ?? null);
      setDocumentMode("read");
    }
    if (
      previewNodeId &&
      !corpus.files.some((file) => file.id === previewNodeId) &&
      !corpus.nodes.some((node) => node.id === previewNodeId)
    ) {
      setPreviewNodeId(null);
    }
  }, [corpus.files, corpus.nodes, previewNodeId, selectedDocumentId]);

  const openDocument = (documentId: string) => {
    setSelectedDocumentId(documentId);
    setPreviewNodeId(null);
    setDocumentMode("read");
    setView("editor");
  };
  const previewNode = (nodeId: string) => {
    setPreviewNodeId(nodeId);
    setSearchQuery("");
    setSearchOpen(false);
    if (view === "editor") setView("graph");
  };
  const selectScope = (scopeId: string | null) => {
    if (scopeId === BIG_BRAIN_SIDEBAR_ROOT_ID) {
      setActiveScopeId(null);
      setPreviewNodeId(BIG_BRAIN_SIDEBAR_ROOT_ID);
      setView("graph");
      return;
    }
    setActiveScopeId(scopeId);
    setPreviewNodeId(null);
    setView("graph");
  };

  return (
    <div
      data-big-brain-shell="true"
      className="flex h-full min-h-0 flex-col bg-background text-foreground"
    >
      <header className="relative z-30 flex min-h-16 flex-wrap items-center justify-between gap-3 border-border border-b bg-card/50 px-4 py-2.5">
        <div className="min-w-0">
          <h1 className="truncate font-semibold text-base">{headerTitle}</h1>
          <p className="truncate text-muted-foreground text-xs">
            Explore and manage your Cortex knowledge.
          </p>
        </div>

        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
          <div className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
            <Input
              type="search"
              className="h-9 pl-9"
              value={searchQuery}
              placeholder="Search documents, brains…"
              aria-label="Search documents and brains"
              aria-expanded={searchOpen && searchQuery.trim().length > 0}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setSearchOpen(true);
              }}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => window.setTimeout(() => setSearchOpen(false), 150)}
            />
            {searchOpen && searchQuery.trim() ? (
              <div className="absolute top-11 z-40 max-h-80 w-full overflow-y-auto rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-lg">
                {results.length === 0 ? (
                  <p className="px-3 py-4 text-center text-muted-foreground text-sm">
                    No matches
                  </p>
                ) : (
                  results.map((result) => (
                    <button
                      key={result.id}
                      type="button"
                      className="block w-full rounded-lg px-3 py-2 text-left hover:bg-accent hover:text-accent-foreground"
                      onMouseDown={(event) => {
                        event.preventDefault();
                        previewNode(result.id);
                      }}
                    >
                      <strong className="block truncate text-sm">
                        {result.name.replace(/\.md$/i, "")}
                      </strong>
                      <span className="block truncate text-muted-foreground text-xs">
                        {result.moduleTitle} / {result.path}
                      </span>
                    </button>
                  ))
                )}
              </div>
            ) : null}
          </div>

          <fieldset className="flex shrink-0 items-center rounded-lg border border-border/70 bg-muted/40 p-0.5">
            <legend className="sr-only">Big Brain view</legend>
            {VIEW_OPTIONS.map((option) => {
              const Icon = option.icon;
              const active = view === option.id;
              return (
                <Button
                  key={option.id}
                  type="button"
                  variant="ghost"
                  size="xs"
                  className={cn(
                    active
                      ? "bg-background text-foreground shadow-xs hover:bg-background"
                      : "text-muted-foreground",
                  )}
                  aria-pressed={active}
                  onClick={() => setView(option.id)}
                >
                  <Icon />
                  {option.label}
                </Button>
              );
            })}
          </fieldset>

          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Open source settings"
              >
                <Settings2 />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-96 max-w-[90vw]">
              <div className="space-y-3">
                <div>
                  <h2 className="font-medium text-sm">Cortex source</h2>
                  <p className="mt-0.5 text-muted-foreground text-xs">
                    Local vault used by this Big Brain.
                  </p>
                </div>
                <label
                  htmlFor="big-brain-source-path"
                  className="grid gap-1.5 text-xs"
                >
                  <span className="font-medium">Source path</span>
                  <Input
                    id="big-brain-source-path"
                    value={sourceDraft}
                    onChange={(event) => setSourceDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") onSourceReload(sourceDraft);
                    }}
                    aria-label="Cortex source path"
                  />
                </label>
                <Button
                  type="button"
                  size="sm"
                  className="w-full"
                  onClick={() => onSourceReload(sourceDraft)}
                >
                  <RefreshCw />
                  Reload source
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-72 shrink-0 flex-col border-border border-r bg-card/40">
          <BigBrainSidebar
            corpus={corpus}
            selectedDocumentId={selectedDocumentId}
            activeScopeId={activeScopeId}
            onDocumentSelect={openDocument}
            onScopeSelect={selectScope}
            onHoverScope={setHoverScopeId}
          />
        </aside>

        <main className="relative min-w-0 flex-1 bg-background">
          {view === "editor" ? (
            selectedFile ? (
              <BigBrainDocument
                file={selectedFile}
                corpus={corpus}
                vaultPath={sourcePath}
                mode={documentMode}
                onModeChange={setDocumentMode}
                onBackToGraph={() => setView("graph")}
                onWikiLinkPreview={previewNode}
              />
            ) : (
              <EmptyDocument />
            )
          ) : view === "graph" ? (
            <BigBrainGraph
              corpus={corpus}
              selectedDocumentId={selectedDocumentId}
              previewNodeId={previewNodeId}
              hoverScopeId={effectiveHoverScope}
              onDocumentSelect={openDocument}
              onDocumentPreview={setPreviewNodeId}
              onHoverScope={setHoverScopeId}
            />
          ) : (
            <BigBrainView3D
              corpus={corpus}
              focusedIds={focus.focusedIds}
              selectedDocumentId={selectedDocumentId}
              onNodeHover={(nodeId) =>
                setHoverScopeId(
                  nodeId ? getBigBrainNodeScopeId(corpus, nodeId) : null,
                )
              }
              onDocumentSelect={previewNode}
            />
          )}

          {preview && view !== "graph" ? (
            <BigBrainPreviewPanel
              preview={preview}
              corpus={corpus}
              onClose={() => setPreviewNodeId(null)}
              onPreview={setPreviewNodeId}
              onOpenDocument={openDocument}
            />
          ) : null}
        </main>
      </div>
    </div>
  );
}
