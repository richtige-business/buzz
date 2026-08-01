import { TerminalSquare, Trash2 } from "lucide-react";
import * as React from "react";

import type { Project } from "@/features/projects/hooks";
import { projectTerminalLabel } from "@/features/projects/ui/useOpenProjectTerminal";
import { cn } from "@/shared/lib/cn";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/alert-dialog";
import { Button } from "@/shared/ui/button";
import { DropdownMenuItem } from "@/shared/ui/dropdown-menu";
import { ProjectListRowMenu } from "./ProjectListRowMenu";

/**
 * Full-bleed overlay that turns an entire card or row into one open target.
 *
 * Everything interactive that sits on top of it needs `relative z-10`,
 * otherwise the overlay swallows the click.
 */
export function ProjectCardButton({
  project,
  onOpen,
  className,
}: {
  project: Project;
  onOpen: (project: Project) => void;
  className?: string;
}) {
  return (
    <button
      className={cn("absolute inset-0", className)}
      onClick={() => onOpen(project)}
      type="button"
    >
      <span className="sr-only">View {project.name}</span>
    </button>
  );
}

export function ProjectActionsMenu({
  project,
  hasLocal,
  canDelete,
  disabled,
  onDelete,
  onOpenTerminal,
}: {
  project: Project;
  hasLocal: boolean;
  canDelete: boolean;
  disabled: boolean;
  onDelete: (project: Project) => Promise<void> | void;
  onOpenTerminal: (project: Project) => Promise<void> | void;
}) {
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  return (
    <AlertDialog onOpenChange={setConfirmOpen} open={confirmOpen}>
      <ProjectListRowMenu label={`More options for ${project.name}`}>
        <DropdownMenuItem
          onSelect={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void onOpenTerminal(project);
          }}
        >
          <TerminalSquare className="h-4 w-4" />
          {projectTerminalLabel(hasLocal)}
        </DropdownMenuItem>
        <DropdownMenuItem
          className="text-destructive focus:text-destructive"
          disabled={!canDelete || disabled}
          onSelect={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (canDelete && !disabled) {
              setConfirmOpen(true);
            }
          }}
        >
          <Trash2 className="h-4 w-4" />
          Delete project
        </DropdownMenuItem>
      </ProjectListRowMenu>
      <AlertDialogContent
        data-testid={`project-delete-confirm-${project.dtag}`}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Delete project?</AlertDialogTitle>
          <AlertDialogDescription>
            Delete {project.name} from Projects for everyone. This can only be
            done for projects you own and cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel asChild>
            <Button disabled={disabled} type="button" variant="outline">
              Cancel
            </Button>
          </AlertDialogCancel>
          <AlertDialogAction asChild>
            <Button
              data-testid={`project-delete-confirm-button-${project.dtag}`}
              disabled={disabled}
              onClick={(event) => {
                event.preventDefault();
                void Promise.resolve(onDelete(project)).finally(() =>
                  setConfirmOpen(false),
                );
              }}
              type="button"
              variant="destructive"
            >
              {disabled ? "Deleting..." : "Delete project"}
            </Button>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
