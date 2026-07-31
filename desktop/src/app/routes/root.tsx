import { createRootRoute } from "@tanstack/react-router";

import { AppShell } from "@/app/AppShell";
import { WorkspaceShellProvider } from "@/features/workspace/model/WorkspaceShellContext";

export const Route = createRootRoute({
  component: RootShell,
});

/**
 * The real Buzz shell, wrapped in the deins workspace state. Buzz's own
 * routing, sidebar, chat and relay behaviour are untouched — the workspace
 * layer is additive.
 */
function RootShell() {
  return (
    <WorkspaceShellProvider>
      <AppShell />
    </WorkspaceShellProvider>
  );
}
