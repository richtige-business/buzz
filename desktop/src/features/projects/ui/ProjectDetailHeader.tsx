import { ExternalLink } from "lucide-react";

import type { Project } from "@/features/projects/hooks";
import { Button } from "@/shared/ui/button";

export type ProjectDetailHeaderProps = {
  project: Project;
  /** Already scheme-checked; rendered as a link only when present. */
  safeWebUrl: string | null;
};

/**
 * Title block of the project screen: the project's name and its own sentence.
 *
 * The name is set in the display serif, per DIRECTION > Type — the display
 * face carries page headlines. The projects list heading already does this, so
 * a sans title here broke the pairing halfway through the same journey.
 *
 * The description is the same sentence the card showed in the list. Leaving it
 * out made the detail screen the one place a project could not say what it is.
 */
export function ProjectDetailHeader({
  project,
  safeWebUrl,
}: ProjectDetailHeaderProps) {
  return (
    <section className="space-y-3">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <h2 className="truncate font-serif text-2xl text-foreground tracking-tight">
              {project.name}
            </h2>
            {safeWebUrl ? (
              <Button
                asChild
                aria-label="Open project web page"
                className="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground"
                size="icon-xs"
                variant="ghost"
              >
                <a href={safeWebUrl} rel="noopener noreferrer" target="_blank">
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </Button>
            ) : null}
          </div>
          {project.description ? (
            <p className="max-w-3xl text-muted-foreground text-sm leading-relaxed">
              {project.description}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
