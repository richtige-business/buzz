import { cn } from "@/shared/lib/cn";
import { WORKSPACE_APPS } from "@/features/workspace/model/workspaceApps";
import { BrandIcon } from "@/features/workspace/ui/BrandIcon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";

/**
 * Connected-app bar, sitting immediately right of the centred agent bar.
 *
 * Only rendered while a conversation is open — never on the dashboards.
 * Selecting an app opens it as the working surface beside the conversation.
 */
export function WorkspaceAppBar({
  activeApp,
  onSelectApp,
}: {
  activeApp: string | null;
  onSelectApp: (appId: string | null) => void;
}) {
  return (
    <div
      className="flex h-[40px] items-center gap-1.5 rounded-[13px] border border-border/45 bg-background/55 px-2 py-[4px] backdrop-blur-sm"
      data-testid="workspace-app-bar"
    >
      {WORKSPACE_APPS.map((app) => {
        const isActive = app.id === activeApp;
        const Icon = app.icon;
        return (
          <Tooltip key={app.id}>
            <TooltipTrigger asChild>
              <button
                aria-label={app.name}
                aria-pressed={isActive}
                className={cn(
                  "grid size-8 place-items-center rounded-lg transition-colors",
                  isActive
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-background/70 hover:text-foreground",
                )}
                data-testid={`workspace-app-${app.id}`}
                onClick={() => onSelectApp(isActive ? null : app.id)}
                type="button"
              >
                {Icon ? (
                  <Icon className="size-[17px]" />
                ) : (
                  <BrandIcon className="size-[17px]" name={app.name} />
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{app.name}</TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}
