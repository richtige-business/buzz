import { createFileRoute } from "@tanstack/react-router";

import { useChannelsQuery } from "@/features/channels/hooks";
import { useSendMessageMutation } from "@/features/messages/hooks";
import { useWorkspaceAgents } from "@/features/workspace/model/useWorkspaceAgents";
import { AgentTerminalChat } from "@/features/workspace/ui/chat/AgentTerminalChat";
import { useIdentityQuery } from "@/shared/api/hooks";
import type { Channel, Identity } from "@/shared/api/types";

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
  const identityQuery = useIdentityQuery();
  const channel = (channelsQuery.data ?? []).find(
    (candidate) => candidate.id === chatId,
  );

  if (channelsQuery.isLoading) {
    return <p className="p-6 text-sm text-muted-foreground">Loading chat…</p>;
  }

  if (
    channel?.conversationKind !== "personal_agent" ||
    channel.channelType !== "stream" ||
    channel.visibility !== "private" ||
    channel.archivedAt !== null
  ) {
    return <p className="p-6 text-sm text-muted-foreground">Chat not found.</p>;
  }

  const agent =
    agents.find((candidate) =>
      channel.memberPubkeys.some(
        (pubkey) => pubkey.toLowerCase() === candidate.pubkey.toLowerCase(),
      ),
    ) ?? conductor;
  // Remount per chat so composer and window state do not leak across
  // conversations.
  return (
    <EstablishedPersonalChat
      agentId={agent?.id ?? "unknown-agent"}
      agentPubkey={agent?.pubkey ?? null}
      channel={channel}
      identity={identityQuery.data}
      key={channel.id}
    />
  );
}

function EstablishedPersonalChat({
  agentId,
  agentPubkey,
  channel,
  identity,
}: {
  agentId: string;
  agentPubkey: string | null;
  channel: Channel;
  identity: Identity | undefined;
}) {
  const sendMessage = useSendMessageMutation(channel, identity);

  return (
    <AgentTerminalChat
      channel={channel}
      chat={{ agentId, turns: [] }}
      onSend={async (content) => {
        try {
          await sendMessage.mutateAsync({
            targetChannel: channel,
            content,
            mentionPubkeys: agentPubkey ? [agentPubkey] : [],
          });
          return true;
        } catch {
          return false;
        }
      }}
    />
  );
}
