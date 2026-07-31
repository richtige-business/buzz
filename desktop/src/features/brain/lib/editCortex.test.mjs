import assert from "node:assert/strict";
import test from "node:test";

import {
  createCortexBrain,
  createCortexFolder,
  createCortexMarkdown,
  createCortexSubBrain,
  trashCortexFolder,
} from "./editCortex.ts";

test("sidebar mutations use path-safe named Buzz commands", async () => {
  const calls = [];
  const invoke = async (command, args) => {
    calls.push([command, args]);
    return command === "create_cortex_sub_brain" ||
      command === "create_cortex_brain"
      ? {
          folderPath: "agents/planning-brain",
          anchorPath: "agents/planning-brain/planning-brain.md",
        }
      : "agents/created";
  };

  await createCortexBrain("/vault", "Research", invoke);
  await createCortexMarkdown("/vault", "agents", "Plan", invoke);
  await createCortexFolder("/vault", "agents", "Notes", invoke);
  await createCortexSubBrain("/vault", "agents", "Planning", invoke);
  await trashCortexFolder("/vault", "agents/old-brain", invoke);

  assert.deepEqual(calls, [
    ["create_cortex_brain", { path: "/vault", name: "Research" }],
    [
      "create_cortex_markdown",
      { path: "/vault", parentPath: "agents", title: "Plan" },
    ],
    [
      "create_cortex_folder",
      { path: "/vault", parentPath: "agents", name: "Notes" },
    ],
    [
      "create_cortex_sub_brain",
      { path: "/vault", parentPath: "agents", name: "Planning" },
    ],
    ["trash_cortex_folder", { path: "/vault", folderPath: "agents/old-brain" }],
  ]);
});
