import * as React from "react";
import { useNavigate } from "@tanstack/react-router";

import { cn } from "@/shared/lib/cn";
import {
  type WorkspaceArea,
  useOptionalWorkspaceShell,
} from "@/features/workspace/model/WorkspaceShellContext";
import {
  WorkspaceCouncilsSection,
  WorkspaceRecentChats,
  WorkspaceSidebarNav,
} from "@/features/workspace/ui/WorkspaceSidebarNav";
import { WorkspaceSpaceSelector } from "@/features/workspace/ui/WorkspaceSpaceSelector";

const AREAS: readonly { id: WorkspaceArea; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "spaces", label: "Spaces" },
];

/**
 * Home / Spaces switch, pinned above the search field.
 *
 * Home is the personal command centre; Spaces holds every persistent
 * multi-actor context (Councils, Channels, DMs, Communities) regardless of
 * whether it is private or shared.
 */
export function WorkspaceScopeSwitch() {
  const shell = useOptionalWorkspaceShell();
  if (!shell) {
    return null;
  }

  return (
    <>
      <div
        className="mb-2 grid h-[30px] grid-cols-2 gap-0.5 rounded-lg bg-sidebar-foreground/8 p-[3px]"
        data-testid="workspace-scope-switch"
      >
        {AREAS.map((area) => {
          const isActive = shell.area === area.id;
          return (
            <button
              aria-pressed={isActive}
              className={cn(
                "rounded-md text-xs font-semibold transition-colors",
                isActive
                  ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-sm"
                  : "text-sidebar-foreground/70 hover:text-sidebar-foreground",
              )}
              data-testid={`workspace-scope-${area.id}`}
              key={area.id}
              onClick={() => shell.setArea(area.id)}
              type="button"
            >
              {area.label}
            </button>
          );
        })}
      </div>
      <WorkspaceSpaceSelector />
    </>
  );
}

/**
 * Wraps the sidebar's scrollable body.
 *
 * Renders the scope-aware resource navigation, then either Home's single
 * "Recent chats" section or — in Spaces — Councils followed by Buzz's own
 * channel, DM and community sections (passed through as `children`).
 *
 * `onNewChat` is Buzz's native new-message action (its DM picker). Spaces still
 * wants it, but Home must not: a personal agent chat is started by writing in
 * the dashboard composer, not by picking a person. Home therefore ends the
 * current conversation and returns to the dashboard, where the composer is the
 * one entry point.
 */
export function WorkspaceSidebarBody({
  children,
  onNewChat,
}: {
  children: React.ReactNode;
  onNewChat: () => void;
}) {
  const shell = useOptionalWorkspaceShell();
  const navigate = useNavigate();

  const startNewPersonalChat = React.useCallback(() => {
    shell?.endChat();
    void navigate({ to: "/" });
  }, [navigate, shell]);

  if (!shell) {
    return <SidebarBodyLayout>{children}</SidebarBodyLayout>;
  }

  return (
    <SidebarBodyLayout>
      <WorkspaceSidebarNav />
      {shell.area === "home" ? (
        <WorkspaceRecentChats onNewChat={startNewPersonalChat} />
      ) : (
        <>
          <WorkspaceCouncilsSection onOpenCouncil={onNewChat} />
          {children}
        </>
      )}
    </SidebarBodyLayout>
  );
}

function SidebarBodyLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="flex w-full flex-col gap-2 px-[3px]"
      data-sidebar-background
      data-testid="sidebar-scroll-content"
    >
      {children}
    </div>
  );
}
