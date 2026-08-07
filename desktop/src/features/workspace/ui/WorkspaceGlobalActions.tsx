import { useNavigate } from "@tanstack/react-router";
import { Calendar, Inbox, Store } from "lucide-react";

import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { useOptionalWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";

/**
 * Global product destinations: bare icons with hover tooltips, no labelled
 * boxes, pinned to the very top of the sidebar above the search field.
 *
 * Settings is deliberately absent, and Inbox appears only here.
 */

type WorkspaceGlobalActionsProps = {
  onOpenCalendar: () => void;
  onOpenInbox: () => void;
  onOpenMarketplace: () => void;
};

const ACTION_BUTTON_CLASS =
  "h-[26px] w-[26px] rounded-[6px] text-sidebar-foreground/65 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground [&_svg]:size-[15px]";

/**
 * Sidebar placement: a compact toolbar aligned to the same 8px inset as the
 * navigation rows below it.
 *
 * It used to spread across the full sidebar width, which left ~34px of air
 * between each icon — at that spacing the row stopped reading as one control
 * strip and just looked like five unrelated buttons pinned to the sidebar
 * edges.
 */
export function WorkspaceSidebarGlobalActions() {
  const navigate = useNavigate();

  return (
    <div className="mb-1.5 flex items-center px-1.5">
      <WorkspaceGlobalActions
        onOpenCalendar={() => void navigate({ to: "/reminders" })}
        onOpenInbox={() => void navigate({ to: "/inbox" })}
        onOpenMarketplace={() => void navigate({ to: "/marketplace" })}
      />
    </div>
  );
}

export function WorkspaceGlobalActions({
  onOpenCalendar,
  onOpenInbox,
  onOpenMarketplace,
}: WorkspaceGlobalActionsProps) {
  const inboxBadgeCount = useOptionalWorkspaceShell()?.inboxBadgeCount ?? 0;
  // Order: the everyday destinations sit inboard, Marketplace — the one you
  // reach for occasionally — sits at the outer edge.
  const actions = [
    {
      icon: Inbox,
      label: "Inbox",
      onSelect: onOpenInbox,
      testId: "workspace-open-inbox",
    },
    {
      icon: Calendar,
      label: "Calendar",
      onSelect: onOpenCalendar,
      testId: "workspace-open-calendar",
    },
    {
      icon: Store,
      label: "Marketplace",
      onSelect: onOpenMarketplace,
      testId: "workspace-open-marketplace",
    },
  ];

  return (
    <div
      className="flex items-center gap-0.5"
      data-testid="workspace-global-actions"
    >
      {actions.map(({ icon: Icon, label, onSelect, testId }) => (
        <Tooltip key={label}>
          <TooltipTrigger asChild>
            <Button
              aria-label={label}
              className={cn(ACTION_BUTTON_CLASS, "relative")}
              data-testid={testId}
              onClick={onSelect}
              size="icon"
              type="button"
              variant="ghost"
            >
              <Icon />
              {/* The unread count follows the Inbox destination into the top
                  chrome rather than being dropped with the old sidebar entry. */}
              {label === "Inbox" && inboxBadgeCount > 0 ? (
                <span
                  className="absolute -right-0.5 -top-0.5 grid min-w-[14px] place-items-center rounded-full bg-primary px-1 text-3xs font-semibold text-primary-foreground"
                  data-testid="sidebar-home-count"
                >
                  {Math.min(inboxBadgeCount, 99)}
                </span>
              ) : null}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">{label}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  );
}

export { ACTION_BUTTON_CLASS };
