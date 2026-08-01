import { FileStack, Lock, Plus } from "lucide-react";
import type * as React from "react";

import { cn } from "@/shared/lib/cn";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";

type RailCardProps = {
  title: string;
  description?: string;
  /** Small right-aligned badge next to the title, e.g. a visibility hint. */
  badge?: React.ReactNode;
  /** Optional illustration rendered above the description. */
  media?: React.ReactNode;
  onAdd?: () => void;
  addLabel: string;
};

function RailCard({
  addLabel,
  badge,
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
    </section>
  );
}

export type ProjectContextRailProps = {
  onAddContext?: () => void;
  onAddInstructions?: () => void;
  onAddScheduled?: () => void;
  onOpenMemory?: () => void;
};

/**
 * Right-hand rail of the project home screen: the four surfaces that make up a
 * project's standing context — what the agents are told, what they remember,
 * what they can read, and what runs on a schedule.
 */
export function ProjectContextRail({
  onAddContext,
  onAddInstructions,
  onAddScheduled,
  onOpenMemory,
}: ProjectContextRailProps) {
  return (
    <aside className="buzz-glass divide-border/60 overflow-hidden rounded-2xl border-0">
      <RailCard
        addLabel="Add instructions"
        description="Add instructions to tailor responses in this project."
        onAdd={onAddInstructions}
        title="Instructions"
      />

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
        onAdd={onOpenMemory}
        title="Memory"
      />

      <RailCard
        addLabel="Add context"
        description="Add PDFs, documents, or other text to reference in this project."
        media={<FileStack className="size-10 text-muted-foreground" />}
        onAdd={onAddContext}
        title="Context"
      />

      <RailCard
        addLabel="Add scheduled task"
        description="Set up recurring tasks for this project."
        onAdd={onAddScheduled}
        title="Scheduled"
      />
    </aside>
  );
}
