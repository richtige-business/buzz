import assert from "node:assert/strict";
import test from "node:test";

import {
  INITIAL_PERSONAL_CHAT_SETUP,
  reducePersonalChatSetup,
} from "./personalChatSetupMachine.ts";
import { runPersonalChatSetup } from "./personalChatController.ts";

const agent = {
  pubkey: "agent-1",
  status: "stopped",
  backend: { type: "local" },
};
const channel = { id: "channel-1" };

test("setup calls start, create, attach, and send in order", async () => {
  const calls = [];
  const actions = [];
  const state = reducePersonalChatSetup(INITIAL_PERSONAL_CHAT_SETUP, {
    type: "begin",
    requestId: "request-1",
    prompt: "Inspect this",
    agentPubkey: agent.pubkey,
  });
  const result = await runPersonalChatSetup(
    state,
    agent,
    {
      startAgent: async () => {
        calls.push("start");
        return { ...agent, status: "running" };
      },
      createChannel: async (input) => {
        calls.push(["create", input]);
        return channel;
      },
      attachAgent: async () => {
        calls.push("attach");
      },
      sendMessage: async () => {
        calls.push("send");
        return { eventId: "event-1" };
      },
    },
    (action) => actions.push(action),
  );

  assert.equal(result, true);
  assert.deepEqual(
    calls.map((call) => (Array.isArray(call) ? call[0] : call)),
    ["start", "create", "attach", "send"],
  );
  assert.deepEqual(calls[1][1], {
    name: "Inspect this",
    channelType: "stream",
    visibility: "private",
    conversationKind: "personal_agent",
  });
  assert.equal(actions.at(-1).type, "sent");
});

test("retry from attach failure reuses the created channel", async () => {
  const actions = [];
  const failed = {
    ...INITIAL_PERSONAL_CHAT_SETUP,
    requestId: "request-1",
    prompt: "Inspect this",
    agentPubkey: agent.pubkey,
    channel,
    stage: "attaching-agent",
  };
  let creates = 0;
  const result = await runPersonalChatSetup(
    failed,
    agent,
    {
      startAgent: async () => {
        throw new Error("must not start");
      },
      createChannel: async () => {
        creates += 1;
        return channel;
      },
      attachAgent: async () => {},
      sendMessage: async () => ({ eventId: "event-1" }),
    },
    (action) => actions.push(action),
  );

  assert.equal(result, true);
  assert.equal(creates, 0);
  assert.equal(actions.at(-1).type, "sent");
});
