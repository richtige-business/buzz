import type { Channel } from "@/shared/api/types";

/**
 * True for the private you-and-your-agent surface shown under Home.
 *
 * The member bound is `< 3`, not `=== 2`, so it is the exact complement of
 * `shouldPromotePersonalAgentConversation`. Requiring exactly two left a gap:
 * a chat is created first and the agent attached a moment later, so between
 * those two steps the channel has one member and satisfied neither rule. This
 * one predicate drives both surfaces — `WorkspaceSidebarNav`'s Recent chats
 * and `AppShell`'s channel list, which excludes what Recent chats owns — so a
 * channel falling through the gap vanished from Home *and* surfaced under
 * Channels in Spaces at the same time.
 */
export function isPersonalAgentConversation(channel: Channel): boolean {
  return (
    channel.conversationKind === "personal_agent" &&
    channel.channelType === "stream" &&
    channel.visibility === "private" &&
    channel.memberCount < 3 &&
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
