import {
  Brain,
  Network,
  Pencil,
  RefreshCw,
  Search,
  Settings2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  isEditableBigBrainFile,
  readCortexFile,
  writeCortex,
} from "@/features/brain/lib/editCortex";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import {
  createCortexBrain,
  createCortexFolder,
  createCortexMarkdown,
  createCortexSubBrain,
  trashCortexFolder,
} from "@/features/brain/lib/editCortex";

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
  acknowledgeBigBrainDocumentSave,
  createBigBrainDocumentState,
  editBigBrainDocument,
  persistBigBrainDocument,
  reconcileBigBrainDocuments,
  recordBigBrainDocumentConflict,
  replaceBigBrainDocumentWithDisk,
  scheduleBigBrainAutosave,
  type BigBrainDocumentState,
} from "./bigBrainDocumentState.ts";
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
    (context.selectedDocumentId
      ? vaultIdForNode(corpus, context.selectedDocumentId)
      : null) ??
    (context.previewNodeId
      ? vaultIdForNode(corpus, context.previewNodeId)
      : null) ??
    activeScope?.vaultId;
  if (!vaultId) return "Big Brain";
  const vaultNode = corpus.nodes.find(
    (candidate) => candidate.id === `brain:vault:${vaultId}`,
  );
  const moduleTitle = corpus.files.find(
    (candidate) => candidate.vaultId === vaultId,
  )?.moduleTitle;
  return (
    vaultNode?.sourceTitle ?? moduleTitle ?? vaultNode?.title ?? "Big Brain"
  );
}

/** Resolve a path returned by a Cortex mutation after the live vault refresh. */
export function resolveCreatedDocumentId(
  corpus: BigBrainCorpus,
  path: string,
): string | null {
  return (
    corpus.files.find(
      (candidate) => candidate.source === "local" && candidate.path === path,
    )?.id ?? null
  );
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
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [pendingCreatedPath, setPendingCreatedPath] = useState<string | null>(
    null,
  );
  const [documents, setDocumentsState] = useState(() =>
    createBigBrainDocumentState(corpus.files),
  );
  const documentsRef = useRef(documents);
  const savingIdsRef = useRef(new Set<string>());
  const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});

  const updateDocuments = useCallback(
    (update: (current: BigBrainDocumentState) => BigBrainDocumentState) => {
      setDocumentsState((current) => {
        const next = update(current);
        documentsRef.current = next;
        return next;
      });
    },
    [],
  );

  useEffect(() => setSourceDraft(sourcePath), [sourcePath]);
  useEffect(() => {
    updateDocuments((current) =>
      reconcileBigBrainDocuments(current, corpus.files),
    );
  }, [corpus.files, updateDocuments]);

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

  const persistDocument = useCallback(
    async (documentId: string, overwrite = false) => {
      const file = corpus.files.find(
        (candidate) => candidate.id === documentId,
      );
      const document = documentsRef.current.files[documentId];
      if (
        !file ||
        !document ||
        !isEditableBigBrainFile(file) ||
        savingIdsRef.current.has(documentId) ||
        (!document.dirty && !overwrite)
      ) {
        return;
      }

      savingIdsRef.current.add(documentId);
      setSavingIds(new Set(savingIdsRef.current));
      setSaveErrors((current) => {
        if (!(documentId in current)) return current;
        const next = { ...current };
        delete next[documentId];
        return next;
      });
      try {
        const result = await persistBigBrainDocument(
          document,
          sourcePath,
          file,
          overwrite,
          { read: readCortexFile, write: writeCortex },
        );
        if (result.status === "conflict") {
          updateDocuments((current) =>
            recordBigBrainDocumentConflict(
              current,
              documentId,
              result.diskContent,
            ),
          );
          return;
        }
        updateDocuments((current) =>
          acknowledgeBigBrainDocumentSave(
            current,
            documentId,
            result.savedContent,
          ),
        );
      } catch (error) {
        setSaveErrors((current) => ({
          ...current,
          [documentId]: error instanceof Error ? error.message : String(error),
        }));
      } finally {
        savingIdsRef.current.delete(documentId);
        setSavingIds(new Set(savingIdsRef.current));
      }
    },
    [corpus.files, sourcePath, updateDocuments],
  );

  const loadDiskDocument = useCallback(
    async (documentId: string) => {
      const file = corpus.files.find(
        (candidate) => candidate.id === documentId,
      );
      if (!file || savingIdsRef.current.has(documentId)) return;
      savingIdsRef.current.add(documentId);
      setSavingIds(new Set(savingIdsRef.current));
      try {
        const diskContent = await readCortexFile(sourcePath, file.path);
        updateDocuments((current) =>
          replaceBigBrainDocumentWithDisk(current, documentId, diskContent),
        );
        setSaveErrors((current) => {
          if (!(documentId in current)) return current;
          const next = { ...current };
          delete next[documentId];
          return next;
        });
      } catch (error) {
        setSaveErrors((current) => ({
          ...current,
          [documentId]: error instanceof Error ? error.message : String(error),
        }));
      } finally {
        savingIdsRef.current.delete(documentId);
        setSavingIds(new Set(savingIdsRef.current));
      }
    },
    [corpus.files, sourcePath, updateDocuments],
  );

  const autosaveDocumentIds = useMemo(
    () =>
      corpus.files
        .filter((file) => {
          const document = documents.files[file.id];
          return (
            isEditableBigBrainFile(file) &&
            document?.dirty &&
            !document.conflict
          );
        })
        .map((file) => file.id),
    [corpus.files, documents],
  );
  const dirtyDocumentIds = useMemo(
    () =>
      new Set(
        Object.values(documents.files)
          .filter((document) => document.dirty)
          .map((document) => document.fileId),
      ),
    [documents],
  );

  useEffect(() => {
    if (autosaveDocumentIds.length === 0) return;
    return scheduleBigBrainAutosave(() => {
      void (async () => {
        for (const documentId of autosaveDocumentIds) {
          await persistDocument(documentId);
        }
      })();
    });
  }, [autosaveDocumentIds, persistDocument]);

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

  useEffect(() => {
    if (!pendingCreatedPath) return;
    const createdDocumentId = resolveCreatedDocumentId(
      corpus,
      pendingCreatedPath,
    );
    if (!createdDocumentId) return;
    setSelectedDocumentId(createdDocumentId);
    setPreviewNodeId(null);
    setDocumentMode("edit");
    setView("editor");
    setPendingCreatedPath(null);
  }, [corpus, pendingCreatedPath]);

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
  const runSidebarMutation = async <Result,>(
    mutation: () => Promise<Result>,
    createdPath?: (result: Result) => string,
  ) => {
    try {
      const result = await mutation();
      if (createdPath) setPendingCreatedPath(createdPath(result));
      setMutationError(null);
    } catch (error) {
      setMutationError(
        error instanceof Error
          ? error.message
          : "The Cortex could not be changed.",
      );
    }
  };
  const addBrain = () => {
    const name = window.prompt("Name of the new Brain", "New");
    if (!name) return;
    void runSidebarMutation(
      () => createCortexBrain(sourcePath, name),
      (result) => result.anchorPath,
    );
  };
  const createMarkdown = (folder: { path: string }) => {
    const title = window.prompt("Title of the new Markdown file", "New Note");
    if (!title) return;
    void runSidebarMutation(
      () => createCortexMarkdown(sourcePath, folder.path, title),
      (path) => path,
    );
  };
  const createFolder = (folder: { path: string }) => {
    const name = window.prompt("Name of the new folder", "New Folder");
    if (!name) return;
    void runSidebarMutation(() =>
      createCortexFolder(sourcePath, folder.path, name),
    );
  };
  const createSubBrain = (folder: { path: string }) => {
    const name = window.prompt("Name of the new Sub-Brain", "New");
    if (!name) return;
    void runSidebarMutation(
      () => createCortexSubBrain(sourcePath, folder.path, name),
      (result) => result.anchorPath,
    );
  };
  const deleteSubBrain = (folder: { name: string; path: string }) => {
    if (
      !window.confirm(
        `Move the sub-brain "${folder.name}" and everything in it to .brain-trash?`,
      )
    ) {
      return;
    }
    void runSidebarMutation(() => trashCortexFolder(sourcePath, folder.path));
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
          {mutationError ? (
            <div className="m-2 rounded-lg bg-destructive/10 px-3 py-2 text-destructive text-xs">
              {mutationError}
            </div>
          ) : null}
          <BigBrainSidebar
            corpus={corpus}
            selectedDocumentId={selectedDocumentId}
            activeScopeId={activeScopeId}
            dirtyDocumentIds={dirtyDocumentIds}
            onDocumentSelect={openDocument}
            onScopeSelect={selectScope}
            onHoverScope={setHoverScopeId}
            onAddBrain={addBrain}
            onCreateMarkdown={createMarkdown}
            onCreateFolder={createFolder}
            onCreateSubBrain={createSubBrain}
            onDeleteSubBrain={deleteSubBrain}
          />
        </aside>

        <main className="relative min-w-0 flex-1 bg-background">
          {view === "editor" ? (
            selectedFile ? (
              documents.files[selectedFile.id] ? (
                <BigBrainDocument
                  file={selectedFile}
                  mode={documentMode}
                  documentState={documents.files[selectedFile.id]}
                  saving={savingIds.has(selectedFile.id)}
                  saveError={saveErrors[selectedFile.id]}
                  onModeChange={setDocumentMode}
                  onBackToGraph={() => setView("graph")}
                  onDraftChange={(content) => {
                    updateDocuments((current) =>
                      editBigBrainDocument(current, selectedFile.id, content),
                    );
                    setSaveErrors((current) => {
                      if (!(selectedFile.id in current)) return current;
                      const next = { ...current };
                      delete next[selectedFile.id];
                      return next;
                    });
                  }}
                  onSave={() => void persistDocument(selectedFile.id)}
                  onUseDisk={() => void loadDiskDocument(selectedFile.id)}
                  onOverwrite={() =>
                    void persistDocument(selectedFile.id, true)
                  }
                />
              ) : (
                <EmptyDocument />
              )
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
