import assert from "node:assert/strict";
import test from "node:test";

import {
  recentPersonalAgentConversations,
  shouldPromotePersonalAgentConversation,
} from "./personalAgentConversations.ts";

function channel(id, overrides = {}) {
  return {
    id,
    name: id,
    channelType: "stream",
    visibility: "private",
    description: "",
    topic: null,
    purpose: null,
    memberCount: 2,
    memberPubkeys: [],
    lastMessageAt: null,
    archivedAt: null,
    participants: [],
    participantPubkeys: [],
    isMember: true,
    ttlSeconds: null,
    ttlDeadline: null,
    conversationKind: "personal_agent",
    ...overrides,
  };
}

test("Recent Chats excludes a personal classification once a third member joined", () => {
  const chats = recentPersonalAgentConversations([
    channel("two-members"),
    channel("promoted", { memberCount: 3 }),
  ]);

  assert.deepEqual(
    chats.map((chat) => chat.id),
    ["two-members"],
  );
});

test("a classified chat promotes only when its third member arrives", () => {
  assert.equal(shouldPromotePersonalAgentConversation(channel("two")), false);
  assert.equal(
    shouldPromotePersonalAgentConversation(
      channel("three", { memberCount: 3 }),
    ),
    true,
  );
});
