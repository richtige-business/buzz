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

test("a chat still waiting for its agent stays under Home", () => {
  // The window between "channel created" and "agent attached": one member.
  // It used to satisfy neither rule, so it fell out of Recent chats and into
  // the Channels list at the same time.
  const chats = recentPersonalAgentConversations([
    channel("agent-pending", { memberCount: 1 }),
  ]);

  assert.deepEqual(
    chats.map((chat) => chat.id),
    ["agent-pending"],
  );
});

test("the two rules are complements — no channel satisfies both or neither", () => {
  for (const memberCount of [0, 1, 2, 3, 4]) {
    const subject = channel(`n-${memberCount}`, { memberCount });
    const personal = recentPersonalAgentConversations([subject]).length === 1;
    const promoted = shouldPromotePersonalAgentConversation(subject);
    assert.notEqual(
      personal,
      promoted,
      `memberCount ${memberCount} must match exactly one rule`,
    );
  }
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
