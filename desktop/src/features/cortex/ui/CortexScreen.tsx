import { Brain, PanelRight } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import { vaultNavItems } from "@/features/workspace/model/workspaceVaultNav";
import { useFeatureSnapshot } from "@/shared/features";
import { Button } from "@/shared/ui/button";
import type { DocId } from "../ipc/types";
import { vaultClient } from "../ipc/vaultClient";
import { resolveGraphNodeVaultPath } from "../lib/resolveGraphNodeVaultPath";
import { visibleRows } from "../store/treeStore";
import { useVaultSession } from "../store/useVaultSession";
import { CommandPalette, type CortexCommand } from "./CommandPalette";
import { ContextPanel } from "./ContextPanel";
import { PaneArea } from "./PaneArea";
import { QuickSwitcher } from "./QuickSwitcher";

function EmptyState({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="grid h-full place-items-center bg-background px-6 text-center">
      <div>
        <Brain
          aria-hidden
          className="mx-auto size-8 text-muted-foreground/60"
        />
        <h2 className="mt-3 font-medium text-sm">{title}</h2>
        {detail ? (
          <p className="mt-1 text-muted-foreground text-xs">{detail}</p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The Cortex workspace: panes and context — inside Buzz's chrome. The vault
 * tree lives in Buzz's own sidebar now (see `features/workspace`), so this
 * screen no longer carries its own Explorer column.
 */
export function CortexScreen() {
  const session = useVaultSession();
  const shell = useWorkspaceShell();
  const features = useFeatureSnapshot();
  const navItems = useMemo(() => vaultNavItems(features), [features]);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { tree, workspace, docs } = session.state;

  /**
   * Sidebar clicks reach this screen — which may not even be mounted yet,
   * the `/brain` route being lazy — through `WorkspaceShellContext`'s
   * `pendingDocOpen`: the one queue a click on a document row can hand off
   * to whichever screen mounts next. See that context's doc comment for why
   * this handoff lives there and not in `useVaultSession` itself.
   */
  useEffect(() => {
    if (shell.pendingDocOpen == null) return;
    session.open(shell.pendingDocOpen);
    shell.clearPendingDocOpen();
  }, [shell.pendingDocOpen, session.open, shell.clearPendingDocOpen]);

  /**
   * Graph -> sidebar. `PaneArea`'s graph view is the only pane view that has
   * a clicked node's vault-relative path on hand (see `PaneArea.tsx`'s
   * `onRevealDocument`), so it hands the path up here rather than resolving
   * it itself — that keeps the id-to-path bridge
   * (`resolveGraphNodeVaultPath`) out of the rendering component. Best
   * effort: a `null` result (a folder title drifted from its on-disk name)
   * just means the document opens without being revealed.
   */
  const handleRevealDocument = useCallback(
    (relPath: string, docId: DocId) => {
      void resolveGraphNodeVaultPath(
        vaultClient,
        navItems,
        relPath,
        docId,
      ).then((path) => {
        if (path) shell.revealVaultNode(path);
      });
    },
    [navItems, shell],
  );

  const rows = useMemo(() => visibleRows(tree), [tree]);
  const documents = useMemo(
    () =>
      rows
        .filter((row) => row.entry.kind === "document")
        .map((row) => ({
          id: row.entry.id,
          title: row.entry.title,
          context:
            rows.find(
              (other) =>
                other.entry.id === row.parentId &&
                other.entry.kind !== "document",
            )?.entry.title ?? "Cortex",
        })),
    [rows],
  );
  const titles = useMemo(
    () => new Map(rows.map((row) => [row.entry.id, row.entry.title])),
    [rows],
  );

  const { split, toggleContext } = session;
  const commands = useMemo<CortexCommand[]>(
    () => [
      {
        id: 1,
        title: "Split pane right",
        context: "Panes",
        run: () => split("vertical"),
      },
      {
        id: 2,
        title: "Split pane down",
        context: "Panes",
        run: () => split("horizontal"),
      },
      {
        id: 3,
        title: workspace.contextPanelCollapsed
          ? "Show context panel"
          : "Hide context panel",
        context: "View",
        run: toggleContext,
      },
      {
        id: 4,
        title: "Go to document…",
        context: "View",
        run: () => setSwitcherOpen(true),
      },
    ],
    [split, toggleContext, workspace.contextPanelCollapsed],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.metaKey && !event.ctrlKey) return;
      const key = event.key.toLowerCase();
      if (key === "o") {
        event.preventDefault();
        setSwitcherOpen((open) => !open);
      } else if (key === "p") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (session.status === "loading")
    return <EmptyState title="Opening the Cortex…" />;
  if (session.status === "error") {
    return (
      <EmptyState
        title="Could not open the vault"
        detail={session.message ?? undefined}
      />
    );
  }
  if (session.status === "empty") {
    return (
      <EmptyState
        title="Nothing in this Cortex yet"
        detail="Point the Cortex screen at a vault in settings."
      />
    );
  }

  const activePane = workspace.panes[workspace.focusedPaneId];
  const activeDocId = activePane?.activeTab ?? null;

  return (
    <div
      data-testid="cortex-screen"
      className="flex h-full min-h-0 bg-background text-foreground"
    >
      <main className="min-w-0 flex-1">
        <PaneArea
          workspace={workspace}
          docs={docs}
          titles={titles}
          onOpen={session.open}
          onRevealDocument={handleRevealDocument}
          onFocusTab={session.focusTab}
          onCloseTab={session.closeTab}
          onViewChange={session.setView}
          watching={session.watching}
          indexing={session.indexing}
        />
      </main>

      {workspace.contextPanelCollapsed ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Show context panel"
          className="self-start"
          onClick={session.toggleContext}
        >
          <PanelRight aria-hidden className="size-4" />
        </Button>
      ) : (
        <aside className="w-64 shrink-0 border-border border-s">
          <ContextPanel docId={activeDocId} onOpen={session.open} />
        </aside>
      )}

      <QuickSwitcher
        open={switcherOpen}
        entries={documents}
        onPick={session.open}
        onClose={() => setSwitcherOpen(false)}
      />

      <CommandPalette
        open={paletteOpen}
        commands={commands}
        onClose={() => setPaletteOpen(false)}
      />
    </div>
  );
}
