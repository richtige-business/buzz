import type { Channel } from "@/shared/api/types";

/** True only for the private two-member surface shown under Home. */
export function isPersonalAgentConversation(channel: Channel): boolean {
  return (
    channel.conversationKind === "personal_agent" &&
    channel.channelType === "stream" &&
    channel.visibility === "private" &&
    channel.memberCount === 2 &&
    channel.archivedAt === null
  );
}

/** The third participant permanently turns the same channel into a Space. */
export function shouldPromotePersonalAgentConversation(
  channel: Channel,
): boolean {
  return (
    channel.conversationKind === "personal_agent" && channel.memberCount >= 3
  );
}

/** Most recently active chats first; channels promoted to Spaces are excluded. */
export function recentPersonalAgentConversations(
  channels: readonly Channel[],
): readonly Channel[] {
  return [...channels]
    .filter(isPersonalAgentConversation)
    .sort((left, right) => {
      const leftActivity = left.lastMessageAt ?? "";
      const rightActivity = right.lastMessageAt ?? "";
      return rightActivity.localeCompare(leftActivity);
    });
}
