import assert from "node:assert/strict";
import test from "node:test";

import { parseAgentToolActivity } from "./AgentToolActivityCard.tsx";

test("parses only completed or failed durable tool summaries", () => {
  assert.deepEqual(
    parseAgentToolActivity(
      JSON.stringify({ title: "Read file", status: "completed", result: "ok" }),
    ),
    { title: "Read file", status: "completed", result: "ok" },
  );
  assert.equal(
    parseAgentToolActivity(
      JSON.stringify({ title: "Read file", status: "running", result: "" }),
    ),
    null,
  );
});
