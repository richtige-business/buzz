import { X } from "lucide-react";

import { cn } from "@/shared/lib/cn";
import type { DocCache } from "../store/docStore";
import type { Pane, WorkspaceState } from "../store/workspaceStore";
import { DocumentPane } from "./DocumentPane";

export type PaneAreaProps = {
  workspace: WorkspaceState;
  docs: DocCache;
  titles: ReadonlyMap<number, string>;
  onOpen: (docId: number) => void;
  onFocusTab: (docId: number) => void;
  onCloseTab: (docId: number) => void;
};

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
    <div className="flex shrink-0 items-center gap-0.5 overflow-x-auto border-border border-b px-1">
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
 * Panes side by side. Only the active tab of each pane renders — inactive tabs
 * keep their identity in the store but hold no DOM (Obsidian's deferred views).
 */
export function PaneArea({
  workspace,
  docs,
  titles,
  onOpen,
  onFocusTab,
  onCloseTab,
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
          <TabStrip
            pane={pane}
            titles={titles}
            onFocusTab={onFocusTab}
            onCloseTab={onCloseTab}
          />
          <div className="min-h-0 flex-1">
            {pane.activeTab === null ? (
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
