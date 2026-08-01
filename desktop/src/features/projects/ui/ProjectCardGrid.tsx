import type {
  Project,
  ProjectActivitySummary,
} from "@/features/projects/hooks";
import {
  getProjectUpdatedAt,
  relativeTime,
} from "@/features/projects/lib/projectsViewHelpers";
import { Card } from "@/shared/ui/card";
import { ProjectActionsMenu, ProjectCardButton } from "./ProjectCardActions";

const DEFAULT_DESCRIPTION = "A shared space for internal git work.";

/**
 * Announced project statuses that read as a label rather than a state.
 *
 * `status` is a free-form tag on the project announcement, so this maps the
 * ones we name ourselves and falls through to the raw value for anything a
 * relay invents. `active` is the default and never renders a badge — a badge
 * on every card carries no information.
 */
const STATUS_BADGE_LABELS: Record<string, string> = {
  archived: "Archived",
  example: "Example project",
  template: "Template",
};

function projectBadgeLabel(status: string): string | null {
  if (!status || status === "active") {
    return null;
  }
  return STATUS_BADGE_LABELS[status] ?? status;
}

function ProjectCardBadge({ status }: { status: string }) {
  const label = projectBadgeLabel(status);

  if (!label) {
    return null;
  }

  return (
    <span className="shrink-0 rounded-full border border-border/60 px-2 py-0.5 text-2xs leading-4 text-muted-foreground">
      {label}
    </span>
  );
}

export type ProjectCardProps = {
  project: Project;
  summary: ProjectActivitySummary | undefined;
  hasLocal: boolean;
  canDelete: boolean;
  deleteDisabled: boolean;
  onDelete: (project: Project) => Promise<void> | void;
  onOpen: (project: Project) => void;
  onOpenTerminal: (project: Project) => Promise<void> | void;
};

/**
 * Project card in the reference treatment: title, a two-line description, and
 * the last-updated date on the footer baseline.
 *
 * Deliberately not a metrics card. Commit counts, contributor stacks and the
 * activity sparkline live in the list view and on the project itself; what
 * this grid answers is "which project is this and is it still warm", which
 * two lines of the project's own words answer better than four numbers.
 *
 * The description keeps its two-line box even when it renders one line, so
 * every footer in a row sits on the same baseline.
 */
export function ProjectCard({
  project,
  summary,
  hasLocal,
  canDelete,
  deleteDisabled,
  onDelete,
  onOpen,
  onOpenTerminal,
}: ProjectCardProps) {
  return (
    <Card
      className="buzz-glass buzz-glass-interactive buzz-press buzz-press-surface group relative flex flex-col gap-3 border-0 bg-transparent p-4 shadow-none"
      data-testid={`project-card-${project.dtag}`}
    >
      <ProjectCardButton
        className="rounded-xl focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        onOpen={onOpen}
        project={project}
      />

      {/* Fixed height: the badge is two pixels taller than the title, and
          without a floor a badged card would sit its footer off the baseline
          of the unbadged card beside it. */}
      <div className="flex min-h-6 min-w-0 items-center justify-between gap-3">
        <h3 className="min-w-0 truncate font-semibold text-foreground text-sm leading-5">
          {project.name}
        </h3>
        <ProjectCardBadge status={project.status} />
      </div>

      <p className="line-clamp-2 min-h-10 text-muted-foreground text-sm leading-5">
        {project.description || DEFAULT_DESCRIPTION}
      </p>

      <div className="mt-auto flex min-w-0 items-center justify-between gap-3 border-border/50 border-t pt-3">
        <span className="truncate text-muted-foreground/70 text-xs leading-4">
          Updated {relativeTime(getProjectUpdatedAt(project, summary))}
        </span>
        {/* Sits above the full-card overlay, so it needs its own stacking. */}
        <div className="relative z-10 shrink-0 opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100">
          <ProjectActionsMenu
            canDelete={canDelete}
            disabled={deleteDisabled}
            hasLocal={hasLocal}
            onDelete={onDelete}
            onOpenTerminal={onOpenTerminal}
            project={project}
          />
        </div>
      </div>
    </Card>
  );
}

export type ProjectCardGridProps = {
  projects: Project[];
  summaries: Record<string, ProjectActivitySummary> | undefined;
  isProjectDeletable: (project: Project) => boolean;
  deleteDisabled: boolean;
  hasLocalCheckout: (project: Project) => boolean;
  onDelete: (project: Project) => Promise<void> | void;
  onOpen: (project: Project) => void;
  onOpenTerminal: (project: Project) => Promise<void> | void;
};

/**
 * Two-column project grid.
 *
 * Two columns and not three: the card's subject is a sentence of prose, and a
 * third column narrows it to the point where the two-line description clamps
 * on almost every project.
 */
export function ProjectCardGrid({
  projects,
  summaries,
  isProjectDeletable,
  deleteDisabled,
  hasLocalCheckout,
  onDelete,
  onOpen,
  onOpenTerminal,
}: ProjectCardGridProps) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {projects.map((project) => (
        <ProjectCard
          canDelete={isProjectDeletable(project)}
          deleteDisabled={deleteDisabled}
          hasLocal={hasLocalCheckout(project)}
          key={project.id}
          onDelete={onDelete}
          onOpen={onOpen}
          onOpenTerminal={onOpenTerminal}
          project={project}
          summary={summaries?.[project.repoAddress]}
        />
      ))}
    </div>
  );
}
