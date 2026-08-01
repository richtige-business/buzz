import * as React from "react";
import { useLocation } from "@tanstack/react-router";

import { useAppNavigation } from "@/app/navigation/useAppNavigation";
import { cn } from "@/shared/lib/cn";
import { useOptionalWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import { useWorkspaceAgents } from "@/features/workspace/model/useWorkspaceAgents";
import { ConversationModeToggle } from "@/features/workspace/ui/ConversationModeToggle";
import { WorkspaceAgentBar } from "@/features/workspace/ui/WorkspaceAgentBar";
import { WorkspaceAppBar } from "@/features/workspace/ui/WorkspaceAppBar";

/**
 * The workspace's own chrome, carried by the surface rather than the window
 * header: the Chat/Canvas switch on the left, the agent bar and connected-app
 * bar centred.
 *
 * Every surface renders this one component, which is what keeps the switch in
 * an identical position across dashboards, agent chats and Buzz conversations.
 */
export function WorkspaceSurfaceBars({
  className,
  showConversationToggle = false,
}: {
  className?: string;
  /** Only conversations have a canvas, so only they show the switch. */
  showConversationToggle?: boolean;
}) {
  const shell = useOptionalWorkspaceShell();
  const location = useLocation();
  const { goAgents, goHome } = useAppNavigation();
  const { agents } = useWorkspaceAgents();

  React.useEffect(() => {
    if (
      !shell ||
      agents.length === 0 ||
      agents.some((agent) => agent.id === shell.activeAgentId)
    ) {
      return;
    }
    shell.setActiveAgentId(
      (agents.find((agent) => agent.conductor) ?? agents[0]).id,
    );
  }, [agents, shell]);

  if (!shell) {
    return null;
  }

  return (
    <div
      className={cn(
        "relative z-20 flex h-14 shrink-0 items-center px-4",
        className,
      )}
      data-testid="workspace-surface-bars"
    >
      {showConversationToggle ? <ConversationModeToggle /> : null}

      {/* The two bars are centred together as one group. Centring the agent bar
          alone and hanging the app bar off its edge leaves the pair visibly
          lopsided, since the app bar is the wider of the two. */}
      <div className="pointer-events-none absolute inset-x-0 flex justify-center">
        <div className="pointer-events-auto flex items-center gap-3">
          <WorkspaceAgentBar
            activeAgentId={shell.activeAgentId}
            agents={agents}
            onAddAgent={() => void goAgents()}
            onSelectAgent={(agentId) => {
              shell.setActiveAgentId(agentId);
              // In Home the agent bar switches the personal dashboard's agent;
              // in Spaces it is a lens and must not leave the current room.
              if (shell.area === "home" && location.pathname !== "/") {
                void goHome();
              }
            }}
          />
          <WorkspaceAppBar
            activeApp={shell.activeApp}
            onSelectApp={shell.setActiveApp}
          />
        </div>
      </div>
    </div>
  );
}
