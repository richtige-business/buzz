import { FileStack, Lock, Plus, X } from "lucide-react";
import type * as React from "react";

import type {
  ProjectContextItem,
  ProjectScheduledTask,
} from "@/features/projects/useProjectWorkspace";
import { cn } from "@/shared/lib/cn";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { ProjectContextMenu } from "./ProjectContextMenu";

type RailCardProps = {
  title: string;
  description?: string;
  /** Small right-aligned badge next to the title, e.g. a visibility hint. */
  badge?: React.ReactNode;
  /** Optional illustration rendered above the description. */
  media?: React.ReactNode;
  onAdd?: () => void;
  addLabel: string;
  /** Replaces the default add button, e.g. with a menu trigger. */
  action?: React.ReactNode;
  children?: React.ReactNode;
};

function RailCard({
  action,
  addLabel,
  badge,
  children,
  description,
  media,
  onAdd,
  title,
}: RailCardProps) {
  return (
    <section className="border-border/60 border-b px-5 py-4 last:border-b-0">
      <header className="flex items-center justify-between gap-2">
        <h3 className="font-medium text-foreground text-sm">{title}</h3>
        <div className="flex items-center gap-2">
          {badge}
          {action ?? (
            <Button
              aria-label={addLabel}
              className="size-7 rounded-full text-muted-foreground hover:text-foreground"
              onClick={onAdd}
              size="icon"
              type="button"
              variant="ghost"
            >
              <Plus className="size-4" />
            </Button>
          )}
        </div>
      </header>

      {media ? (
        <div className="mt-4 flex justify-center opacity-70">{media}</div>
      ) : null}

      {description ? (
        <p
          className={cn(
            "text-muted-foreground text-xs leading-relaxed",
            media ? "mt-3 text-center" : "mt-1",
          )}
        >
          {description}
        </p>
      ) : null}

      {children}
    </section>
  );
}

/** One saved item with a remove control that appears on hover or focus. */
function RailItem({
  label,
  onRemove,
  removeLabel,
  meta,
}: {
  label: string;
  onRemove: () => void;
  removeLabel: string;
  meta?: string;
}) {
  return (
    <li className="group/item flex items-start gap-2 rounded-md px-1 py-1.5 transition-colors hover:bg-foreground/[0.04]">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-foreground text-xs">{label}</span>
        {meta ? (
          <span className="block truncate text-2xs text-muted-foreground">
            {meta}
          </span>
        ) : null}
      </span>
      <Button
        aria-label={removeLabel}
        className="size-5 shrink-0 rounded-full text-muted-foreground opacity-0 transition-opacity focus-visible:opacity-100 group-hover/item:opacity-100"
        onClick={onRemove}
        size="icon"
        type="button"
        variant="ghost"
      >
        <X className="size-3" />
      </Button>
    </li>
  );
}

const CONTEXT_SOURCE_LABEL: Record<ProjectContextItem["source"], string> = {
  canva: "Canva",
  device: "Uploaded",
  drive: "Drive",
  folder: "Folder",
  github: "GitHub",
  text: "Text",
};

const APPROVAL_LABEL: Record<ProjectScheduledTask["approval"], string> = {
  automatic: "Approves automatically",
  manual: "Needs your approval",
  skip: "Skips all approvals",
};

export type ProjectContextRailProps = {
  instructions: string;
  context: readonly ProjectContextItem[];
  scheduled: readonly ProjectScheduledTask[];
  onEditInstructions: () => void;
  onAddContext: (source: ProjectContextItem["source"]) => void;
  onRemoveContext: (id: string) => void;
  onAddScheduled: () => void;
  onRemoveScheduled: (id: string) => void;
};

/**
 * Right-hand rail of the project screen: the four surfaces that make up a
 * project's standing context — what the agents are told, what they remember,
 * what they can read, and what runs on a schedule.
 *
 * Each card shows its own content once it has some. Before this the rail was
 * four permanent invitations that never changed no matter what you did, so
 * there was no way to tell a project you had briefed from one you had not.
 */
export function ProjectContextRail({
  context,
  instructions,
  onAddContext,
  onAddScheduled,
  onEditInstructions,
  onRemoveContext,
  onRemoveScheduled,
  scheduled,
}: ProjectContextRailProps) {
  return (
    <aside className="buzz-glass divide-border/60 overflow-hidden rounded-2xl border-0">
      <RailCard
        addLabel={instructions ? "Edit instructions" : "Add instructions"}
        description={
          instructions
            ? undefined
            : "Add instructions to tailor responses in this project."
        }
        onAdd={onEditInstructions}
        title="Instructions"
      >
        {instructions ? (
          <button
            className="mt-1 block w-full rounded-md px-1 py-1 text-left text-muted-foreground text-xs leading-relaxed transition-colors hover:bg-foreground/[0.04] hover:text-foreground"
            onClick={onEditInstructions}
            type="button"
          >
            <span className="line-clamp-4">{instructions}</span>
          </button>
        ) : null}
      </RailCard>

      <RailCard
        addLabel="Open memory"
        badge={
          <Badge
            className="gap-1 rounded-full px-2 py-0 font-normal text-2xs"
            variant="secondary"
          >
            <Lock className="size-3" />
            Only you
          </Badge>
        }
        description="Project memory will show here after a few chats."
        title="Memory"
        // Memory is written by conversations, not by a person, so there is
        // nothing for an add button to do. It gets none rather than a dead one.
        action={<span className="size-7" />}
      />

      <RailCard
        action={<ProjectContextMenu onPick={onAddContext} />}
        addLabel="Add context"
        description={
          context.length === 0
            ? "Add PDFs, documents, or other text to reference in this project."
            : undefined
        }
        media={
          context.length === 0 ? (
            <FileStack className="size-10 text-muted-foreground" />
          ) : undefined
        }
        title="Context"
      >
        {context.length > 0 ? (
          <ul className="mt-2 space-y-0.5">
            {context.map((item) => (
              <RailItem
                key={item.id}
                label={item.label}
                meta={CONTEXT_SOURCE_LABEL[item.source]}
                onRemove={() => onRemoveContext(item.id)}
                removeLabel={`Remove ${item.label}`}
              />
            ))}
          </ul>
        ) : null}
      </RailCard>

      <RailCard
        addLabel="Add scheduled task"
        description={
          scheduled.length === 0
            ? "Set up recurring tasks for this project."
            : undefined
        }
        onAdd={onAddScheduled}
        title="Scheduled"
      >
        {scheduled.length > 0 ? (
          <ul className="mt-2 space-y-0.5">
            {scheduled.map((task) => (
              <RailItem
                key={task.id}
                label={task.name}
                meta={APPROVAL_LABEL[task.approval]}
                onRemove={() => onRemoveScheduled(task.id)}
                removeLabel={`Remove ${task.name}`}
              />
            ))}
          </ul>
        ) : null}
      </RailCard>
    </aside>
  );
}
