import { useLocation } from "@tanstack/react-router";

import { useAppNavigation } from "@/app/navigation/useAppNavigation";
import { useOptionalWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import { WorkspaceAgentBar } from "@/features/workspace/ui/WorkspaceAgentBar";
import { WorkspaceAppBar } from "@/features/workspace/ui/WorkspaceAppBar";

/**
 * The deins additions to Buzz's top chrome, kept out of `AppTopChrome` itself
 * so that file stays a thin layout shell.
 *
 * The chrome carries the centred agent bar and, beside it, the connected-app
 * bar. The global destination icons live at the top of the sidebar instead.
 */
export function WorkspaceTopChromeSlots() {
  const shell = useOptionalWorkspaceShell();
  const location = useLocation();
  const { goAgents, goHome } = useAppNavigation();

  // Rendered by routes that may sit outside the workspace provider.
  if (!shell) {
    return null;
  }

  // The agent bar itself stays exactly centred in the chrome; the app bar is
  // positioned off it rather than sharing a flex row, so its presence never
  // shifts the agent bar off centre.
  return (
    <div className="relative">
      <WorkspaceAgentBar
        activeAgentId={shell.activeAgentId}
        onAddAgent={() => void goAgents()}
        onSelectAgent={(agentId) => {
          shell.setActiveAgentId(agentId);
          // In Home the agent bar switches the personal dashboard's agent; in
          // Spaces it is an agent lens and must not leave the current room.
          if (shell.area === "home" && location.pathname !== "/") {
            void goHome();
          }
        }}
      />
      {/* Global chrome alongside the agent bar, so a connected app is one
          click away from the dashboards too. */}
      <div className="absolute left-full top-1/2 ml-3 -translate-y-1/2">
        <WorkspaceAppBar
          activeApp={shell.activeApp}
          onSelectApp={shell.setActiveApp}
        />
      </div>
    </div>
  );
}
