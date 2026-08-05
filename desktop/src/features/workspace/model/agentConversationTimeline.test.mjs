import assert from "node:assert/strict";
import test from "node:test";

import {
  filterSupersededLiveTools,
  selectVisibleLiveItems,
} from "./agentConversationTimeline.ts";

test("durable tool summaries replace matching terminal live tools", () => {
  const live = [
    { id: "tool:channel-1:call-1", type: "tool" },
    { id: "tool:channel-1:call-2", type: "tool" },
    { id: "message:channel-1:turn-1", type: "message" },
  ];
  assert.deepEqual(
    filterSupersededLiveTools(live, new Set(["call-1"])).map((item) => item.id),
    ["tool:channel-1:call-2", "message:channel-1:turn-1"],
  );
});

test("a running turn shows live work minus already-durable tools", () => {
  const live = [
    { id: "tool:channel-1:call-1", type: "tool" },
    { id: "tool:channel-1:call-2", type: "tool" },
    { id: "assistant:channel-1:turn-1", type: "message" },
  ];
  assert.deepEqual(
    selectVisibleLiveItems(live, new Set(["call-1"]), true).map(
      (item) => item.id,
    ),
    ["tool:channel-1:call-2", "assistant:channel-1:turn-1"],
  );
});

test("a finished turn shows no live items, so nothing renders twice", () => {
  // The completed assistant message and the durable tool summary are already
  // on the channel; keeping the live copies would double both, and they would
  // still be there when the conversation is reopened.
  const live = [
    { id: "tool:channel-1:call-1", type: "tool" },
    { id: "assistant:channel-1:turn-1", type: "message" },
  ];
  assert.deepEqual(selectVisibleLiveItems(live, new Set(), false), []);
});

test("the finished-turn result keeps a stable reference", () => {
  const first = selectVisibleLiveItems(
    [{ id: "tool:channel-1:call-1", type: "tool" }],
    new Set(),
    false,
  );
  const second = selectVisibleLiveItems([], new Set(["call-1"]), false);
  assert.equal(first, second);
});
