import { createFileRoute } from "@tanstack/react-router";

import { useChannelsQuery } from "@/features/channels/hooks";
import { isPersonalAgentConversation } from "@/features/workspace/model/personalAgentConversations";
import { useWorkspaceAgents } from "@/features/workspace/model/useWorkspaceAgents";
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
  const channelsQuery = useChannelsQuery();
  const { agents, conductor } = useWorkspaceAgents();
  const channel = (channelsQuery.data ?? []).find(
    (candidate) => candidate.id === chatId,
  );

  if (channelsQuery.isLoading) {
    return <p className="p-6 text-sm text-muted-foreground">Loading chat…</p>;
  }

  if (!channel || !isPersonalAgentConversation(channel)) {
    return <p className="p-6 text-sm text-muted-foreground">Chat not found.</p>;
  }

  const agent =
    agents.find((candidate) =>
      channel.memberPubkeys.some(
        (pubkey) => pubkey.toLowerCase() === candidate.pubkey.toLowerCase(),
      ),
    ) ?? conductor;
  const chat = {
    id: channel.id,
    title: channel.name,
    agentId: agent?.id ?? "unknown-agent",
    status: "Connected",
    turns: [],
  };

  // Remount per chat so composer and window state do not leak across
  // conversations.
  return <AgentTerminalChat channel={channel} chat={chat} key={chat.id} />;
}
