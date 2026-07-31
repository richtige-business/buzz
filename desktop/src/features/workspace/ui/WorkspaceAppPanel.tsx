import { ChevronLeft, ChevronRight, X } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { findWorkspaceApp } from "@/features/workspace/model/workspaceApps";
import { BrandIcon } from "@/features/workspace/ui/BrandIcon";
import { useOptionalWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";

/**
 * The connected app opened beside the active conversation.
 *
 * Rendered as a panel over the right of the conversation surface, matching the
 * reference: browser chrome on top, the app's working surface beneath.
 */
export function WorkspaceAppPanel() {
  const shell = useOptionalWorkspaceShell();
  const app = shell?.activeApp ? findWorkspaceApp(shell.activeApp) : undefined;

  if (!shell || !app) {
    return null;
  }

  const Icon = app.icon;

  // z-45 puts the panel above the chat header (z-30/z-40) so its own browser
  // chrome and close control stay reachable, matching the reference overlay.
  return (
    <aside
      className="absolute inset-y-2.5 right-2.5 z-45 flex w-[42%] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
      data-testid="workspace-app-panel"
    >
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-border bg-muted/60 px-2.5">
        <Button className="size-6" disabled size="icon" variant="ghost">
          <ChevronLeft className="size-3.5" />
        </Button>
        <Button className="size-6" disabled size="icon" variant="ghost">
          <ChevronRight className="size-3.5" />
        </Button>
        <span className="flex h-6 flex-1 items-center rounded-md border border-border bg-background px-2.5 text-2xs text-muted-foreground">
          {app.address}
        </span>
        <b className="text-2xs font-semibold text-foreground">{app.name}</b>
        <Button
          aria-label={`Close ${app.name}`}
          className="size-6"
          data-testid="workspace-app-panel-close"
          onClick={() => shell.setActiveApp(null)}
          size="icon"
          variant="ghost"
        >
          <X className="size-3.5" />
        </Button>
      </header>

      <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-gradient-to-br from-background to-muted/40 p-7 text-center">
        <span className="grid size-12 place-items-center rounded-xl border border-border bg-background">
          {Icon ? (
            <Icon className="size-5 text-foreground" />
          ) : (
            <BrandIcon className="size-5" name={app.name} />
          )}
        </span>
        <h3 className="text-base font-medium text-foreground">
          {app.name} workspace
        </h3>
        <p className="max-w-xs text-2xs text-muted-foreground">
          Work in your connected app without leaving the active conversation.
        </p>
      </div>
    </aside>
  );
}
