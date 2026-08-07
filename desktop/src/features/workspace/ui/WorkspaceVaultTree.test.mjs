import assert from "node:assert/strict";
import test from "node:test";

import { matchTopLevelFolder } from "./WorkspaceVaultTree.tsx";

function entry(overrides) {
  return {
    childCount: 0,
    hasError: false,
    id: 1,
    kind: "folder",
    title: "",
    ...overrides,
  };
}

test("matches a top-level folder by title, case-insensitively", () => {
  const entries = [
    entry({ id: 1, title: "Agents" }),
    entry({ id: 2, title: "Library" }),
  ];
  const match = matchTopLevelFolder(entries, "agents");
  assert.equal(match?.id, 1);
});

test("returns undefined when nothing matches", () => {
  const entries = [entry({ id: 1, title: "Agents" })];
  assert.equal(matchTopLevelFolder(entries, "projects"), undefined);
});

test("never matches a document, even with the same title", () => {
  const entries = [entry({ id: 1, kind: "document", title: "agents" })];
  assert.equal(matchTopLevelFolder(entries, "agents"), undefined);
});

test("matches brain and sub_brain kinds, not just plain folders", () => {
  const entries = [entry({ id: 7, kind: "sub_brain", title: "Capabilities" })];
  assert.equal(matchTopLevelFolder(entries, "capabilities")?.id, 7);
});
