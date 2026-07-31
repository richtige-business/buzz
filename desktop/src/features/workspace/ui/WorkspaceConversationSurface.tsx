import type * as React from "react";

import { useOptionalWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import { WorkspaceAppPanel } from "@/features/workspace/ui/WorkspaceAppPanel";
import { WorkspaceCanvas } from "@/features/workspace/ui/WorkspaceCanvas";

/**
 * Wraps a conversation with its workspace surfaces.
 *
 * Chat stays the real Buzz conversation; Canvas is its paired collaboration
 * surface; a connected app opens as a panel over the right of whichever of the
 * two is showing. Buzz's own chat is untouched — it is simply not mounted while
 * the canvas is selected.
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
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      {shell.conversationMode === "canvas" ? <WorkspaceCanvas /> : children}
      <WorkspaceAppPanel />
    </div>
  );
}
