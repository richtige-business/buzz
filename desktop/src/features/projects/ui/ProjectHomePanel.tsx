import { MessageCircle } from "lucide-react";
import * as React from "react";

import {
  type ProjectContextSource,
  useProjectWorkspace,
} from "@/features/projects/useProjectWorkspace";
import { ProjectContextRail } from "./ProjectContextRail";
import { ProjectInstructionsDialog } from "./ProjectInstructionsDialog";
import { ProjectScheduledTaskDialog } from "./ProjectScheduledTaskDialog";
import { ProjectTaskComposer } from "./ProjectTaskComposer";

export type ProjectHomePanelProps = {
  projectId: string;
  projectName: string;
  onStartTask?: (prompt: string) => void;
};

/**
 * Project home: composer on the left, standing context on the right.
 *
 * The two-column split is the point — you brief the work and see what the
 * project already knows in the same glance, without navigating away.
 */
export function ProjectHomePanel({
  onStartTask,
  projectId,
  projectName,
}: ProjectHomePanelProps) {
  const workspace = useProjectWorkspace(projectId);
  const [instructionsOpen, setInstructionsOpen] = React.useState(false);
  const [scheduledOpen, setScheduledOpen] = React.useState(false);

  // Named on the spot rather than through a file picker. The reference opens a
  // system dialog here; wiring one means deciding where the bytes live, and
  // that is the relay question this step deliberately defers. Naming the
  // source keeps the list real and honest about what it is.
  const handleAddContext = React.useCallback(
    (source: ProjectContextSource) => {
      const prompts: Record<ProjectContextSource, string> = {
        canva: "Which Canva design should this project reference?",
        device: "Name the file you want this project to reference",
        drive: "Which Drive document should this project reference?",
        github: "Which repository or path should this project reference?",
        text: "Give this text a name",
      };
      const label = globalThis.prompt(prompts[source])?.trim();
      if (label) workspace.addContext({ label, source });
    },
    [workspace],
  );

  return (
    <div className="grid gap-5 px-6 py-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-h-[24rem] flex-col">
        <ProjectTaskComposer onSubmit={onStartTask} />

        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-10 text-center">
          <MessageCircle className="size-7 text-muted-foreground/70" />
          <p className="max-w-[28rem] text-muted-foreground text-sm leading-relaxed">
            Give the project a task and it&apos;ll pick up your project context
            automatically.
          </p>
        </div>
      </div>

      <ProjectContextRail
        context={workspace.context}
        instructions={workspace.instructions}
        onAddContext={handleAddContext}
        onAddScheduled={() => setScheduledOpen(true)}
        onEditInstructions={() => setInstructionsOpen(true)}
        onRemoveContext={workspace.removeContext}
        onRemoveScheduled={workspace.removeScheduled}
        scheduled={workspace.scheduled}
      />

      <ProjectInstructionsDialog
        onOpenChange={setInstructionsOpen}
        onSave={workspace.setInstructions}
        open={instructionsOpen}
        projectName={projectName}
        value={workspace.instructions}
      />

      <ProjectScheduledTaskDialog
        onOpenChange={setScheduledOpen}
        onSave={workspace.addScheduled}
        open={scheduledOpen}
      />
    </div>
  );
}
