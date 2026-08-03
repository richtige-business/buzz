import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";

import { attachManagedAgentToChannel } from "@/features/agents/channelAgents";
import { channelsQueryKey } from "@/features/channels/hooks";
import {
  createChannel,
  listManagedAgents,
  sendChannelMessage,
} from "@/shared/api/tauri";
import { startManagedAgent } from "@/shared/api/tauriManagedAgents";
import type { Channel } from "@/shared/api/types";
import {
  runPersonalChatSetup,
  type PersonalChatControllerDeps,
} from "./personalChatController";
import {
  INITIAL_PERSONAL_CHAT_SETUP,
  reducePersonalChatSetup,
  type PersonalChatSetupAction,
  type PersonalChatSetupState,
} from "./personalChatSetupMachine";
import type { WorkspaceAgent } from "./workspaceAgentRoster";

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
  /** A real personal-agent channel currently open above the dashboard. */
  pendingChat: PendingChat | null;
  startChat: (prompt: string, agent: WorkspaceAgent) => Promise<boolean>;
  /**
   * What a dashboard composer submits: appends to the open conversation, or
   * starts one if none is running. Sending must never replace the conversation
   * the user is already in.
   */
  sendChatPrompt: (prompt: string, agent: WorkspaceAgent) => Promise<boolean>;
  retryChatSetup: () => Promise<boolean>;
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

export type PendingChat = {
  /** The relay channel exists once setup has created it. */
  channel: Channel | null;
  agent: WorkspaceAgent;
  title: string;
  phase: "creating" | "ready" | "error";
  error: string | null;
};

function personalChatTitle(prompt: string): string {
  const compact = prompt.replaceAll(/\s+/g, " ").trim();
  return compact.length > 48 ? `${compact.slice(0, 48)}…` : compact;
}

const WorkspaceShellContext = React.createContext<WorkspaceShellValue | null>(
  null,
);

export function WorkspaceShellProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const queryClient = useQueryClient();
  const [area, setAreaState] = React.useState<WorkspaceArea>("home");
  const [activeAgentId, setActiveAgentId] = React.useState<string>("");
  const [activeApp, setActiveApp] = React.useState<string | null>(null);
  const [resourceScope, setResourceScope] =
    React.useState<ResourceScope>("home");
  const [conversationMode, setConversationMode] =
    React.useState<ConversationMode>("chat");
  const [inboxBadgeCount, setInboxBadgeCount] = React.useState(0);
  const [pendingChat, setPendingChat] = React.useState<PendingChat | null>(
    null,
  );
  const [chatSetup, setChatSetup] = React.useState<PersonalChatSetupState>(
    INITIAL_PERSONAL_CHAT_SETUP,
  );
  const chatSetupRef = React.useRef(chatSetup);
  const pendingChatRef = React.useRef<PendingChat | null>(null);
  const [isChatExpanded, setIsChatExpanded] = React.useState(false);

  const setActivePersonalChat = React.useCallback(
    (next: PendingChat | null) => {
      pendingChatRef.current = next;
      setPendingChat(next);
    },
    [],
  );

  const dispatchChatSetup = React.useCallback(
    (action: PersonalChatSetupAction) => {
      const next = reducePersonalChatSetup(chatSetupRef.current, action);
      chatSetupRef.current = next;
      setChatSetup(next);
      const chat = pendingChatRef.current;
      if (chat) {
        setActivePersonalChat({
          ...chat,
          channel: next.channel,
          phase:
            next.stage === "ready"
              ? "ready"
              : next.stage === "error"
                ? "error"
                : "creating",
          error: next.error,
        });
      }
      return next;
    },
    [setActivePersonalChat],
  );

  const runSetup = React.useCallback(
    async (state: PersonalChatSetupState, workspaceAgent: WorkspaceAgent) => {
      try {
        const managed = await listManagedAgents();
        const agent = managed.find(
          (candidate) =>
            candidate.pubkey.toLowerCase() ===
            workspaceAgent.pubkey.toLowerCase(),
        );
        if (!agent)
          throw new Error("The selected agent is no longer available.");
        const deps: PersonalChatControllerDeps = {
          startAgent: startManagedAgent,
          createChannel,
          attachAgent: async (channelId, managedAgent) => {
            await attachManagedAgentToChannel(channelId, {
              agent: managedAgent,
              ensureRunning: false,
            });
          },
          sendMessage: (channel, content, recipientPubkey) =>
            sendChannelMessage(
              channel.id,
              content,
              null,
              [],
              [recipientPubkey],
            ),
        };
        const ready = await runPersonalChatSetup(
          state,
          agent,
          deps,
          dispatchChatSetup,
        );
        if (ready) {
          // The conversation is already durable and usable. A transient cache
          // refresh failure must not turn that successful send into a setup
          // error or preserve a draft that was in fact delivered.
          await queryClient
            .invalidateQueries({ queryKey: channelsQueryKey })
            .catch(() => undefined);
        }
        return ready;
      } catch (error) {
        dispatchChatSetup({
          type: "failed",
          error:
            error instanceof Error
              ? error.message
              : "Could not start agent chat.",
        });
        return false;
      }
    },
    [dispatchChatSetup, queryClient],
  );

  const startChat = React.useCallback(
    async (prompt: string, agent: WorkspaceAgent) => {
      const creating: PendingChat = {
        channel: null,
        agent,
        title: personalChatTitle(prompt),
        phase: "creating",
        error: null,
      };
      setActivePersonalChat(creating);
      const state = dispatchChatSetup({
        type: "begin",
        requestId: crypto.randomUUID(),
        prompt,
        agentPubkey: agent.pubkey,
      });
      return runSetup(state, agent);
    },
    [dispatchChatSetup, runSetup, setActivePersonalChat],
  );

  // Every follow-up uses the same channel. While setup is in progress we keep
  // the composer available, but do not manufacture an in-memory transcript.
  const sendChatPrompt = React.useCallback(
    async (prompt: string, agent: WorkspaceAgent) => {
      const current = pendingChatRef.current;
      if (!current) {
        return startChat(prompt, agent);
      }
      if (chatSetupRef.current.stage !== "ready") {
        return false;
      }
      const state = dispatchChatSetup({ type: "send-existing", prompt });
      return runSetup(state, current.agent);
    },
    [dispatchChatSetup, runSetup, startChat],
  );

  const retryChatSetup = React.useCallback(async () => {
    const chat = pendingChatRef.current;
    if (!chat || chatSetupRef.current.stage !== "error") return false;
    const state = dispatchChatSetup({ type: "retry" });
    return runSetup(state, chat.agent);
  }, [dispatchChatSetup, runSetup]);

  // The connected app and the expanded width both belong to the conversation
  // they were set on, so they close with it. Left standing, either would
  // silently carry over onto the next chat that opens from the composer.
  const endChat = React.useCallback(() => {
    setActivePersonalChat(null);
    chatSetupRef.current = INITIAL_PERSONAL_CHAT_SETUP;
    setChatSetup(INITIAL_PERSONAL_CHAT_SETUP);
    setActiveApp(null);
    setIsChatExpanded(false);
  }, [setActivePersonalChat]);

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
      retryChatSetup,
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
      retryChatSetup,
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
