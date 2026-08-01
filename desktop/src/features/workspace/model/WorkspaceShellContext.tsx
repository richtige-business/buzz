import * as React from "react";

import { CONDUCTOR_AGENT_ID } from "@/features/workspace/model/workspaceAgents";

/**
 * Cross-cutting workspace shell state.
 *
 * Deliberately small: page navigation stays on TanStack Router so back/forward
 * keep working. This holds only the state the router cannot express — which
 * scope the sidebar is in, which agent the agent bar has selected, and which
 * connected app is open beside the active conversation.
 */

export type WorkspaceArea = "home" | "spaces";

/** Which workspaces a shared resource page is showing. */
export type ResourceScope = "home" | "spaces" | "all";

/** Chat or its paired collaboration canvas, per conversation. */
export type ConversationMode = "chat" | "canvas";

type WorkspaceShellValue = {
  area: WorkspaceArea;
  setArea: (area: WorkspaceArea) => void;
  activeAgentId: string;
  setActiveAgentId: (agentId: string) => void;
  activeApp: string | null;
  setActiveApp: (app: string | null) => void;
  resourceScope: ResourceScope;
  setResourceScope: (scope: ResourceScope) => void;
  conversationMode: ConversationMode;
  setConversationMode: (mode: ConversationMode) => void;
  /** Unread count rendered on the Inbox icon in the top chrome. */
  inboxBadgeCount: number;
  setInboxBadgeCount: (count: number) => void;
  /**
   * A conversation just started from a dashboard composer. It carries the
   * prompt that opened it and renders at the design bundle's original window
   * size rather than filling the surface.
   */
  pendingChat: PendingChat | null;
  startChat: (prompt: string) => string;
  endChat: () => void;
};

export type PendingChat = { id: string; prompt: string };

const WorkspaceShellContext = React.createContext<WorkspaceShellValue | null>(
  null,
);

export function WorkspaceShellProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [area, setAreaState] = React.useState<WorkspaceArea>("home");
  const [activeAgentId, setActiveAgentId] =
    React.useState<string>(CONDUCTOR_AGENT_ID);
  const [activeApp, setActiveApp] = React.useState<string | null>(null);
  const [resourceScope, setResourceScope] =
    React.useState<ResourceScope>("home");
  const [conversationMode, setConversationMode] =
    React.useState<ConversationMode>("chat");
  const [inboxBadgeCount, setInboxBadgeCount] = React.useState(0);
  const [pendingChat, setPendingChat] = React.useState<PendingChat | null>(
    null,
  );

  // Mock for now: the prompt becomes the conversation's opening message and the
  // agent replies from a fixture. Wiring this to a real run is the next step.
  const startChat = React.useCallback((prompt: string) => {
    const id = `draft-${crypto.randomUUID()}`;
    setPendingChat({ id, prompt });
    return id;
  }, []);

  const endChat = React.useCallback(() => setPendingChat(null), []);

  // Switching scope re-defaults the resource lens: Spaces shows Spaces-only,
  // Home shows Home-only. The user can still override per page.
  const setArea = React.useCallback((next: WorkspaceArea) => {
    setAreaState(next);
    setResourceScope(next === "spaces" ? "spaces" : "home");
  }, []);

  const value = React.useMemo<WorkspaceShellValue>(
    () => ({
      area,
      setArea,
      activeAgentId,
      setActiveAgentId,
      activeApp,
      setActiveApp,
      resourceScope,
      setResourceScope,
      conversationMode,
      setConversationMode,
      inboxBadgeCount,
      setInboxBadgeCount,
      pendingChat,
      startChat,
      endChat,
    }),
    [
      area,
      setArea,
      activeAgentId,
      activeApp,
      resourceScope,
      conversationMode,
      inboxBadgeCount,
      pendingChat,
      startChat,
      endChat,
    ],
  );

  return (
    <WorkspaceShellContext.Provider value={value}>
      {children}
    </WorkspaceShellContext.Provider>
  );
}

export function useWorkspaceShell(): WorkspaceShellValue {
  const value = React.useContext(WorkspaceShellContext);
  if (!value) {
    throw new Error(
      "useWorkspaceShell must be used inside a WorkspaceShellProvider",
    );
  }
  return value;
}

/**
 * Shell state for components that may render outside the provider (the top
 * chrome is mounted by routes that predate the workspace shell).
 */
export function useOptionalWorkspaceShell(): WorkspaceShellValue | null {
  return React.useContext(WorkspaceShellContext);
}

/**
 * Publish the inbox unread count from wherever it is computed (AppShell) to
 * the top chrome, which renders it on the Inbox icon.
 */
export function usePublishInboxBadgeCount(count: number): void {
  const shell = React.useContext(WorkspaceShellContext);
  const setInboxBadgeCount = shell?.setInboxBadgeCount;

  React.useEffect(() => {
    setInboxBadgeCount?.(count);
  }, [count, setInboxBadgeCount]);
}
