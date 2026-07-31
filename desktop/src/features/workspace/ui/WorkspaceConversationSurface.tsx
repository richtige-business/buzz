import type * as React from "react";

import { cn } from "@/shared/lib/cn";
import { useOptionalWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import { WorkspaceAppPanel } from "@/features/workspace/ui/WorkspaceAppPanel";
import { WorkspaceCanvas } from "@/features/workspace/ui/WorkspaceCanvas";
import { WorkspaceSurfaceBars } from "@/features/workspace/ui/WorkspaceSurfaceBars";

/**
 * Wraps a conversation with its workspace surfaces.
 *
 * Chat stays the real Buzz conversation; Canvas is its paired collaboration
 * surface; a connected app opens beside whichever of the two is showing, as a
 * sibling column rather than an overlay. Buzz's own chat is untouched — it is
 * simply not mounted while the canvas is selected.
 */
export function WorkspaceConversationSurface({
  children,
}: {
  children: React.ReactNode;
}) {
  const shell = useOptionalWorkspaceShell();

  if (!shell) {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <WorkspaceSurfaceBars showConversationToggle />
      <div className="flex min-h-0 min-w-0 flex-1 gap-3 pr-3">
        {/* flex-grow below 1 only makes sense against the panel; on its own the
            column must fill the surface, not 85% of it. */}
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-col",
            shell.activeApp ? "flex-[0.85]" : "flex-1",
          )}
        >
          {shell.conversationMode === "canvas" ? <WorkspaceCanvas /> : children}
        </div>
        {shell.activeApp ? (
          <div className="flex min-h-0 min-w-0 flex-[1.35] flex-col pb-3">
            <WorkspaceAppPanel
              app={shell.activeApp}
              onClose={() => shell.setActiveApp(null)}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
