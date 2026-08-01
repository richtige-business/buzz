import { createFileRoute } from "@tanstack/react-router";

import { useOptionalWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import {
  WORKSPACE_CHATS,
  buildDraftChat,
  findWorkspaceChat,
} from "@/features/workspace/model/workspaceChats";
import { AgentTerminalChat } from "@/features/workspace/ui/chat/AgentTerminalChat";

export const Route = createFileRoute("/chats/$chatId")({
  component: ChatRouteComponent,
});

/** A personal agent conversation, opened from Recent chats or a composer. */
function ChatRouteComponent() {
  const { chatId } = Route.useParams();
  const pendingChat = useOptionalWorkspaceShell()?.pendingChat;

  // A conversation just started from a dashboard composer is not in the
  // fixture list yet — it is built from the prompt that opened it, and shows at
  // the design bundle's original window size instead of filling the surface.
  const isDraft = pendingChat?.id === chatId;
  const chat = isDraft
    ? buildDraftChat(pendingChat.id, pendingChat.prompt)
    : (findWorkspaceChat(chatId) ?? WORKSPACE_CHATS[0]);

  // Remount per chat so composer and window state do not leak across
  // conversations.
  return <AgentTerminalChat chat={chat} floating={isDraft} key={chat.id} />;
}
