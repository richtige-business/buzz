import * as React from "react";

import { CONDUCTOR_PERSONA_ID } from "@/features/onboarding/welcomeGuide";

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
   * A conversation running above a dashboard composer. It carries every prompt
   * sent into it so far — the composer that opened it stays mounted and keeps
   * feeding the same conversation.
   */
  pendingChat: PendingChat | null;
  startChat: (prompt: string) => string;
  /**
   * What a dashboard composer submits: appends to the open conversation, or
   * starts one if none is running. Sending must never replace the conversation
   * the user is already in.
   */
  sendChatPrompt: (prompt: string) => void;
  endChat: () => void;
  /**
   * Whether the dashboard's chat panel has dropped its column width and taken
   * over most of the surface, page-variant style. Lives here rather than as
   * local state in the panel because the composer below it — a sibling built
   * by the dashboard, not a child of the panel — has to widen in step, and a
   * shared value is the only way both agree without one reaching into the
   * other's props.
   */
  isChatExpanded: boolean;
  toggleChatExpanded: () => void;
};

export type PendingChat = { id: string; prompts: readonly string[] };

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
    React.useState<string>(CONDUCTOR_PERSONA_ID);
  const [activeApp, setActiveApp] = React.useState<string | null>(null);
  const [resourceScope, setResourceScope] =
    React.useState<ResourceScope>("home");
  const [conversationMode, setConversationMode] =
    React.useState<ConversationMode>("chat");
  const [inboxBadgeCount, setInboxBadgeCount] = React.useState(0);
  const [pendingChat, setPendingChat] = React.useState<PendingChat | null>(
    null,
  );
  const [isChatExpanded, setIsChatExpanded] = React.useState(false);

  // Mock for now: the prompt becomes the conversation's opening message and the
  // agent replies from a fixture. Wiring this to a real run is the next step.
  const startChat = React.useCallback((prompt: string) => {
    const id = `draft-${crypto.randomUUID()}`;
    setPendingChat({ id, prompts: [prompt] });
    return id;
  }, []);

  // Appends rather than replacing: the composer stays put while the panel is
  // open, so a second Enter has to continue the conversation above it. Starting
  // a fresh one there would throw away what the user is looking at.
  const sendChatPrompt = React.useCallback((prompt: string) => {
    setPendingChat((current) =>
      current
        ? { ...current, prompts: [...current.prompts, prompt] }
        : { id: `draft-${crypto.randomUUID()}`, prompts: [prompt] },
    );
  }, []);

  // The connected app and the expanded width both belong to the conversation
  // they were set on, so they close with it. Left standing, either would
  // silently carry over onto the next chat that opens from the composer.
  const endChat = React.useCallback(() => {
    setPendingChat(null);
    setActiveApp(null);
    setIsChatExpanded(false);
  }, []);

  const toggleChatExpanded = React.useCallback(() => {
    setIsChatExpanded((expanded) => !expanded);
  }, []);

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
      sendChatPrompt,
      endChat,
      isChatExpanded,
      toggleChatExpanded,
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
      sendChatPrompt,
      endChat,
      isChatExpanded,
      toggleChatExpanded,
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
