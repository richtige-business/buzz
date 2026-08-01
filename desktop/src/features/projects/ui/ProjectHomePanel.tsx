import { MessageCircle } from "lucide-react";

import { ProjectContextRail } from "./ProjectContextRail";
import { ProjectTaskComposer } from "./ProjectTaskComposer";

export type ProjectHomePanelProps = {
  onStartTask?: (prompt: string) => void;
};

/**
 * Project home: composer on the left, standing context on the right.
 *
 * The two-column split is the point — you brief the work and see what the
 * project already knows in the same glance, without navigating away.
 */
export function ProjectHomePanel({ onStartTask }: ProjectHomePanelProps) {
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

      <ProjectContextRail />
    </div>
  );
}
