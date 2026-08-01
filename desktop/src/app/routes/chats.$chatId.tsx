import { createFileRoute } from "@tanstack/react-router";

import {
  WORKSPACE_CHATS,
  findWorkspaceChat,
} from "@/features/workspace/model/workspaceChats";
import { AgentTerminalChat } from "@/features/workspace/ui/chat/AgentTerminalChat";

export const Route = createFileRoute("/chats/$chatId")({
  component: ChatRouteComponent,
});

/**
 * An established conversation, opened from Recent chats — it fills the surface.
 * A conversation just started from a composer is not routed at all: it pops
 * over the workspace instead (see `WorkspaceChatOverlay`).
 */
function ChatRouteComponent() {
  const { chatId } = Route.useParams();
  const chat = findWorkspaceChat(chatId) ?? WORKSPACE_CHATS[0];

  // Remount per chat so composer and window state do not leak across
  // conversations.
  return <AgentTerminalChat chat={chat} key={chat.id} />;
}
