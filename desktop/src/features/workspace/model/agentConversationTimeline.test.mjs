import assert from "node:assert/strict";
import test from "node:test";

import { filterSupersededLiveTools } from "./agentConversationTimeline.ts";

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
