import { MessageCircle, X } from "lucide-react";
import * as React from "react";

import {
  type ProjectContextSource,
  useProjectWorkspace,
} from "@/features/projects/useProjectWorkspace";
import { Button } from "@/shared/ui/button";
import { ProjectContextDialog } from "./ProjectContextDialog";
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

  const [contextSource, setContextSource] = React.useState<Exclude<
    ProjectContextSource,
    "device" | "folder"
  > | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const folderInputRef = React.useRef<HTMLInputElement>(null);

  // "Upload from device" opens the real OS picker through a hidden file input.
  // This used to call window.prompt, which WKWebView ignores outright — the
  // menu looked wired and did nothing.
  const handlePickSource = React.useCallback((source: ProjectContextSource) => {
    if (source === "device") {
      fileInputRef.current?.click();
      return;
    }
    if (source === "folder") {
      folderInputRef.current?.click();
      return;
    }
    setContextSource(source);
  }, []);

  const handleFiles = React.useCallback(
    (files: FileList | null, ref: React.RefObject<HTMLInputElement | null>) => {
      for (const file of Array.from(files ?? [])) {
        // webkitRelativePath is the path inside the chosen folder, so a folder
        // pick keeps its structure in the label instead of collapsing to a
        // list of bare filenames that no longer say where they came from.
        const relative = (file as File & { webkitRelativePath?: string })
          .webkitRelativePath;
        workspace.addContext({
          label: relative || file.name,
          size: file.size,
          source: relative ? "folder" : "device",
        });
      }
      // Reset so picking the same file twice still fires a change event.
      if (ref.current) ref.current.value = "";
    },
    [workspace],
  );

  return (
    <div className="grid gap-5 px-6 py-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-h-[24rem] flex-col">
        <ProjectTaskComposer
          onSubmit={(prompt) => {
            workspace.addTask(prompt);
            onStartTask?.(prompt);
          }}
        />

        {workspace.tasks.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-10 text-center">
            <MessageCircle className="size-7 text-muted-foreground/70" />
            <p className="max-w-[28rem] text-muted-foreground text-sm leading-relaxed">
              Give the project a task and it&apos;ll pick up your project
              context automatically.
            </p>
          </div>
        ) : (
          <ul className="mt-4 space-y-2">
            {workspace.tasks.map((task) => (
              <li
                className="buzz-glass group/task flex items-start gap-3 rounded-xl border-0 px-4 py-3"
                key={task.id}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-foreground text-sm leading-5">
                    {task.prompt}
                  </span>
                  {/* Says what actually happened. No agent is connected to a
                      project yet, and a spinner or a fake reply here would be
                      the screen lying about its own state. */}
                  <span className="mt-0.5 block text-2xs text-muted-foreground">
                    Briefed · waiting for an agent to be connected
                  </span>
                </span>
                <Button
                  aria-label={`Remove task ${task.prompt}`}
                  className="size-6 shrink-0 rounded-full text-muted-foreground opacity-0 transition-opacity focus-visible:opacity-100 group-hover/task:opacity-100"
                  onClick={() => workspace.removeTask(task.id)}
                  size="icon"
                  type="button"
                  variant="ghost"
                >
                  <X className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ProjectContextRail
        context={workspace.context}
        instructions={workspace.instructions}
        onAddContext={handlePickSource}
        onAddScheduled={() => setScheduledOpen(true)}
        onEditInstructions={() => setInstructionsOpen(true)}
        onRemoveContext={workspace.removeContext}
        onRemoveScheduled={workspace.removeScheduled}
        scheduled={workspace.scheduled}
      />

      <input
        accept="*/*"
        className="hidden"
        multiple
        onChange={(event) => handleFiles(event.target.files, fileInputRef)}
        ref={fileInputRef}
        type="file"
      />

      <input
        className="hidden"
        multiple
        onChange={(event) => handleFiles(event.target.files, folderInputRef)}
        ref={folderInputRef}
        type="file"
        // Not a React prop; set through the DOM so the picker opens in folder
        // mode. React has no typed attribute for it.
        {...{ directory: "", webkitdirectory: "" }}
      />

      <ProjectContextDialog
        onOpenChange={(open) => {
          if (!open) setContextSource(null);
        }}
        onSave={({ body, label }) => {
          if (contextSource) {
            workspace.addContext({ body, label, source: contextSource });
          }
        }}
        source={contextSource}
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
