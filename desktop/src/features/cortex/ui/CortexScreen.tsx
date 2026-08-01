import { Brain, PanelRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Button } from "@/shared/ui/button";
import { visibleRows } from "../store/treeStore";
import { useVaultSession } from "../store/useVaultSession";
import { CommandPalette, type CortexCommand } from "./CommandPalette";
import { ContextPanel } from "./ContextPanel";
import { Explorer } from "./Explorer";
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

/** The Cortex workspace: explorer, panes, context — inside Buzz's chrome. */
export function CortexScreen() {
  const session = useVaultSession();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { tree, workspace, docs } = session.state;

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
      <aside className="flex w-64 shrink-0 flex-col border-border border-e">
        <div className="flex items-center justify-between px-3 py-2">
          <span className="font-medium text-xs">Cortex</span>
          {session.indexing ? (
            <span className="text-2xs text-muted-foreground">Indexing…</span>
          ) : null}
          {!session.watching ? (
            <span className="text-2xs text-destructive">Not live</span>
          ) : null}
        </div>
        <div className="min-h-0 flex-1">
          <Explorer
            tree={tree}
            activeDocId={activeDocId}
            onExpand={session.expand}
            onCollapse={session.collapse}
            onOpen={session.open}
          />
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <PaneArea
          workspace={workspace}
          docs={docs}
          titles={titles}
          onOpen={session.open}
          onFocusTab={session.focusTab}
          onCloseTab={session.closeTab}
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
