import * as React from "react";
import {
  ChevronDown,
  FileText,
  ImageIcon,
  MoreHorizontal,
  Table2,
} from "lucide-react";

import { AgentOrb } from "@/features/agents/ui/AgentOrb";
import { Button } from "@/shared/ui/button";
import {
  LIBRARY_ENTRIES,
  type LibraryEntry,
} from "@/features/workspace/model/workspaceResourceData";
import {
  WorkspaceFindField,
  WorkspacePageShell,
  WorkspaceTabs,
} from "@/features/workspace/ui/resources/WorkspacePageShell";

const TABS = ["All", "Documents", "Images", "Data"] as const;

const KIND_ICON = {
  document: FileText,
  image: ImageIcon,
  data: Table2,
} as const;

const TAB_KIND: Record<string, LibraryEntry["kind"] | null> = {
  All: null,
  Documents: "document",
  Images: "image",
  Data: "data",
};

/** Files and artifacts created, uploaded or saved by you and your agents. */
export function LibraryScreen() {
  const [tab, setTab] = React.useState<string>(TABS[0]);
  const kind = TAB_KIND[tab] ?? null;
  const entries = kind
    ? LIBRARY_ENTRIES.filter((entry) => entry.kind === kind)
    : LIBRARY_ENTRIES;

  return (
    <WorkspacePageShell
      actions={
        <>
          <WorkspaceFindField placeholder="Search library" />
          <Button className="h-8 gap-1 text-xs" size="sm">
            New
            <ChevronDown className="size-3" />
          </Button>
        </>
      }
      description="Files and artifacts created, uploaded or saved by you and your agents."
      title="Library"
    >
      <WorkspaceTabs onValueChange={setTab} tabs={TABS} value={tab} />

      <div className="grid grid-cols-[36px_1fr_150px_92px_28px] items-center border-b border-border pb-2 text-2xs text-muted-foreground">
        <span />
        <span>Name</span>
        <span>Modified</span>
        {/* Size was here. On a screen about what the agents know, how many
            kilobytes a file occupies is the least useful thing we can say
            about it — and it is the column every file browser already has. */}
        <span>Read by</span>
        <span />
      </div>

      {entries.map((entry) => {
        const Icon = KIND_ICON[entry.kind];
        return (
          <div
            className="buzz-press buzz-press-surface grid grid-cols-[36px_1fr_150px_92px_28px] items-center rounded-lg border-border/60 border-b px-1 py-3 text-muted-foreground text-xs transition-colors hover:bg-foreground/[0.04]"
            data-testid="workspace-library-row"
            key={entry.name}
          >
            <span className="grid size-7 place-items-center rounded-lg border border-border bg-background">
              <Icon className="size-3.5" />
            </span>
            <span className="truncate font-medium text-foreground">
              {entry.name}
            </span>
            <span>{entry.modified}</span>
            <span className="flex items-center -space-x-1.5">
              {entry.readers.map((identity) => (
                <AgentOrb
                  identity={identity}
                  key={identity}
                  label={`Read by ${identity}`}
                  size={22}
                  state="idle"
                />
              ))}
            </span>
            <Button className="size-7" size="icon" variant="ghost">
              <MoreHorizontal className="size-3.5" />
            </Button>
          </div>
        );
      })}

      {entries.length === 0 ? (
        <p className="py-8 text-center text-xs text-muted-foreground">
          Nothing here yet.
        </p>
      ) : null}
    </WorkspacePageShell>
  );
}
