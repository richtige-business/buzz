import { useLocation, useNavigate } from "@tanstack/react-router";
import { MoreHorizontal, Plus } from "lucide-react";

import { cn } from "@/shared/lib/cn";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/shared/ui/sidebar";
import { SidebarMenuLabel } from "@/shared/ui/sidebar-menu-label";
import {
  WORKSPACE_DASHBOARD_NAV,
  WORKSPACE_RESOURCE_NAV,
} from "@/features/workspace/model/workspaceNavigation";
import { useWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import {
  COUNCIL_ENTRIES,
  RECENT_CHATS,
} from "@/features/workspace/model/workspaceResourceData";

/**
 * The scope-aware resource navigation shown at the top of the sidebar.
 *
 * Home and Spaces share the same five destinations; only the Dashboard target
 * differs by scope. Home adds a "More" overflow entry, matching the reference.
 */
export function WorkspaceSidebarNav() {
  const { area } = useWorkspaceShell();
  const location = useLocation();
  const navigate = useNavigate();

  const items = [WORKSPACE_DASHBOARD_NAV, ...WORKSPACE_RESOURCE_NAV];

  return (
    <SidebarMenu className="pb-1" data-testid="sidebar-primary-menu">
      {items.map((item) => (
        <SidebarMenuItem key={item.to}>
          <SidebarMenuButton
            data-testid={item.testId}
            isActive={location.pathname === item.to}
            onClick={() => void navigate({ to: item.to })}
            tooltip={item.label}
            type="button"
          >
            <item.icon className="size-4" />
            <SidebarMenuLabel>{item.label}</SidebarMenuLabel>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
      {area === "home" ? (
        <SidebarMenuItem>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton data-testid="workspace-nav-more" type="button">
                <MoreHorizontal className="size-4" />
                <SidebarMenuLabel>More</SidebarMenuLabel>
              </SidebarMenuButton>
            </DropdownMenuTrigger>
            {/* Keeps Buzz destinations reachable that the workspace sidebar no
                longer lists directly, so nothing becomes orphaned. */}
            <DropdownMenuContent align="start" side="right">
              <DropdownMenuItem
                data-testid="open-pulse-view"
                onSelect={() => void navigate({ to: "/pulse" })}
              >
                Pulse
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => void navigate({ to: "/reminders" })}
              >
                Reminders
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => void navigate({ to: "/settings" })}
              >
                Settings
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarMenuItem>
      ) : null}
    </SidebarMenu>
  );
}

/**
 * Home's single "Recent chats" section.
 *
 * Exactly one section with the add control in its header — no separate
 * navigation entry duplicating it below.
 */
export function WorkspaceRecentChats({ onNewChat }: { onNewChat: () => void }) {
  const navigate = useNavigate();

  return (
    <div className="mt-2" data-testid="workspace-recent-chats">
      <div className="flex h-8 items-center justify-between px-2">
        <span className="text-2xs font-bold uppercase tracking-wider text-sidebar-foreground/50">
          Recent chats
        </span>
        <button
          aria-label="New chat"
          className="grid size-5 place-items-center rounded-md text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
          data-testid="workspace-new-chat"
          onClick={onNewChat}
          type="button"
        >
          <Plus className="size-3.5" />
        </button>
      </div>
      <SidebarMenu>
        {RECENT_CHATS.map((chat) => (
          <SidebarMenuItem key={chat.id}>
            <SidebarMenuButton
              className="text-sidebar-foreground/80"
              data-testid={`workspace-recent-chat-${chat.id}`}
              onClick={() =>
                void navigate({
                  to: "/chats/$chatId",
                  params: { chatId: chat.id },
                })
              }
              tooltip={chat.title}
              type="button"
            >
              <span
                aria-hidden
                className="size-1.5 shrink-0 rounded-full bg-sidebar-foreground/40"
              />
              <SidebarMenuLabel>{chat.title}</SidebarMenuLabel>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </div>
  );
}

/**
 * Spaces' Councils section — structured deliberation, listed above Channels
 * and Direct messages as its own group.
 */
export function WorkspaceCouncilsSection({
  onOpenCouncil,
}: {
  onOpenCouncil: () => void;
}) {
  return (
    <div className={cn("mt-1")} data-testid="workspace-councils-section">
      <div className="flex h-8 items-center justify-between px-2">
        <span className="text-2xs font-bold uppercase tracking-wider text-sidebar-foreground/50">
          Councils
        </span>
        <button
          aria-label="New council"
          className="grid size-5 place-items-center rounded-md text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
          data-testid="workspace-new-council"
          onClick={onOpenCouncil}
          type="button"
        >
          <Plus className="size-3.5" />
        </button>
      </div>
      <SidebarMenu>
        {COUNCIL_ENTRIES.map((council) => (
          <SidebarMenuItem key={council.id}>
            <SidebarMenuButton
              onClick={onOpenCouncil}
              tooltip={council.name}
              type="button"
            >
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-full bg-primary/70"
              />
              <SidebarMenuLabel>{council.name}</SidebarMenuLabel>
              {council.detail ? (
                <span className="ml-auto text-2xs text-sidebar-foreground/50">
                  {council.detail}
                </span>
              ) : null}
            </SidebarMenuButton>
            {council.unread ? (
              <SidebarMenuBadge className="right-2 rounded-full bg-primary/15 px-1.5 text-2xs text-primary">
                {council.unread}
              </SidebarMenuBadge>
            ) : null}
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </div>
  );
}
