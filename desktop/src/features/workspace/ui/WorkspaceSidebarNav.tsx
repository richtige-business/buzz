import { useLocation, useNavigate } from "@tanstack/react-router";
import { MoreHorizontal, Plus } from "lucide-react";

import { useFeatureSnapshot } from "@/shared/features";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import {
  SidebarGroup,
  SidebarGroupLabel,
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
import {
  COUNCIL_ENTRIES,
} from "@/features/workspace/model/workspaceResourceData";
import { useChannelsQuery } from "@/features/channels/hooks";
import { recentPersonalAgentConversations } from "@/features/workspace/model/personalAgentConversations";

/**
 * The scope-aware resource navigation shown at the top of the sidebar.
 *
 * Home and Spaces share the same destinations, including the "More" overflow —
 * only the Dashboard target differs by scope.
 */
export function WorkspaceSidebarNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const features = useFeatureSnapshot();

  // Destinations behind a Buzz preview flag disappear while it is off, rather
  // than linking to a page that only reports the feature is disabled.
  const items = [WORKSPACE_DASHBOARD_NAV, ...WORKSPACE_RESOURCE_NAV].filter(
    (item) => !item.feature || features[item.feature],
  );

  return (
    // Wrapped in Buzz's own `SidebarGroup` rather than sitting bare in the
    // scroll body: the group's 8px inset is what puts these rows on exactly the
    // same left and right edge as the Channels and Direct-messages rows below.
    // Without it the workspace destinations ran 8px wider on both sides and
    // read as a different, larger list pinned to the sidebar edge.
    <SidebarGroup className="py-1">
      <SidebarMenu data-testid="sidebar-primary-menu">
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
              {features.pulse ? (
                <DropdownMenuItem
                  data-testid="open-pulse-view"
                  onSelect={() => void navigate({ to: "/pulse" })}
                >
                  Pulse
                </DropdownMenuItem>
              ) : null}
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
      </SidebarMenu>
    </SidebarGroup>
  );
}

/**
 * A section heading in the workspace half of the sidebar.
 *
 * Deliberately Buzz's own `SidebarGroupLabel` rather than a bespoke caption:
 * the workspace sections sit directly above Channels and Direct messages, and
 * a small-caps, bold, letter-spaced heading beside Buzz's plain sentence-case
 * one made the two halves read as different products. The add control is
 * positioned over the label exactly as `SidebarSection` does with its own.
 */
function WorkspaceSectionLabel({
  actionLabel,
  actionTestId,
  onAction,
  title,
}: {
  actionLabel: string;
  actionTestId: string;
  onAction: () => void;
  title: string;
}) {
  return (
    <div className="relative">
      <SidebarGroupLabel>{title}</SidebarGroupLabel>
      <button
        aria-label={actionLabel}
        className="absolute right-1 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-md text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
        data-testid={actionTestId}
        onClick={onAction}
        type="button"
      >
        <Plus className="size-3.5" />
      </button>
    </div>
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
  const channelsQuery = useChannelsQuery();
  const chats = recentPersonalAgentConversations(channelsQuery.data ?? []);

  return (
    <SidebarGroup className="py-0" data-testid="workspace-recent-chats">
      <WorkspaceSectionLabel
        actionLabel="New chat"
        actionTestId="workspace-new-chat"
        onAction={onNewChat}
        title="Recent chats"
      />
      <SidebarMenu>
        {chats.map((chat) => (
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
              tooltip={chat.name}
              type="button"
            >
              <span
                aria-hidden
                className="size-1.5 shrink-0 rounded-full bg-sidebar-foreground/40"
              />
              <SidebarMenuLabel>{chat.name}</SidebarMenuLabel>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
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
    <SidebarGroup className="py-0" data-testid="workspace-councils-section">
      <WorkspaceSectionLabel
        actionLabel="New council"
        actionTestId="workspace-new-council"
        onAction={onOpenCouncil}
        title="Councils"
      />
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
    </SidebarGroup>
  );
}
