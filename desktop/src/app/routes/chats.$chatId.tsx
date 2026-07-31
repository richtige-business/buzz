import { createFileRoute } from "@tanstack/react-router";

import {
  WORKSPACE_CHATS,
  findWorkspaceChat,
} from "@/features/workspace/model/workspaceChats";
import { AgentTerminalChat } from "@/features/workspace/ui/chat/AgentTerminalChat";

export const Route = createFileRoute("/chats/$chatId")({
  component: ChatRouteComponent,
});

/** A personal agent conversation, opened from Recent chats or the composer. */
function ChatRouteComponent() {
  const { chatId } = Route.useParams();
  const chat = findWorkspaceChat(chatId) ?? WORKSPACE_CHATS[0];
  // Remount per chat so the composer and window state do not leak across
  // conversations.
  return <AgentTerminalChat chat={chat} key={chat.id} />;
}
