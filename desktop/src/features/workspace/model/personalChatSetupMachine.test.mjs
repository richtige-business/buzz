import assert from "node:assert/strict";
import test from "node:test";

import {
  INITIAL_PERSONAL_CHAT_SETUP,
  reducePersonalChatSetup,
} from "./personalChatSetupMachine.ts";

const channel = { id: "channel-1" };

test("setup retains its channel and resumes at the failed stage", () => {
  let state = reducePersonalChatSetup(INITIAL_PERSONAL_CHAT_SETUP, {
    type: "begin",
    requestId: "request-1",
    prompt: "Inspect this",
    agentPubkey: "agent-1",
  });
  assert.equal(state.stage, "starting-agent");

  state = reducePersonalChatSetup(state, { type: "agent-started" });
  assert.equal(state.stage, "creating-channel");
  state = reducePersonalChatSetup(state, { type: "channel-created", channel });
  assert.equal(state.stage, "attaching-agent");
  assert.equal(state.channel, channel);

  state = reducePersonalChatSetup(state, {
    type: "failed",
    error: "attach failed",
  });
  assert.equal(state.stage, "error");
  assert.equal(state.failedStage, "attaching-agent");
  assert.equal(state.prompt, "Inspect this");
  assert.equal(state.channel, channel);

  state = reducePersonalChatSetup(state, { type: "retry" });
  assert.equal(state.stage, "attaching-agent");
});

test("a ready chat sends its next prompt without recreating setup", () => {
  const ready = {
    ...INITIAL_PERSONAL_CHAT_SETUP,
    requestId: "request-1",
    prompt: "Initial",
    agentPubkey: "agent-1",
    channel,
    stage: "ready",
    sentEventId: "event-1",
  };
  const sending = reducePersonalChatSetup(ready, {
    type: "send-existing",
    prompt: "Follow up",
  });
  assert.equal(sending.stage, "sending");
  assert.equal(sending.channel, channel);
  assert.equal(sending.prompt, "Follow up");
  assert.equal(sending.sentEventId, null);
});

test("a second begin is ignored while setup is active", () => {
  const state = reducePersonalChatSetup(INITIAL_PERSONAL_CHAT_SETUP, {
    type: "begin",
    requestId: "request-1",
    prompt: "First",
    agentPubkey: "agent-1",
  });
  assert.equal(
    reducePersonalChatSetup(state, {
      type: "begin",
      requestId: "request-2",
      prompt: "Second",
      agentPubkey: "agent-2",
    }),
    state,
  );
});
