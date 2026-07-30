import assert from "node:assert/strict";
import test from "node:test";

import { mergeCortexFiles } from "./mergeCortexFiles.ts";

test("concatenates local and relay files", () => {
  const local = [{ path: "brains/a.md", content: "a" }];
  const relay = [{ path: "relay/x.md", content: "x" }];
  const merged = mergeCortexFiles(local, relay);
  assert.equal(merged.length, 2);
  assert.deepEqual(merged.map((f) => f.path).sort(), [
    "brains/a.md",
    "relay/x.md",
  ]);
});

test("on a duplicate path, the local file wins", () => {
  const local = [{ path: "p.md", content: "LOCAL" }];
  const relay = [{ path: "p.md", content: "RELAY" }];
  const merged = mergeCortexFiles(local, relay);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].content, "LOCAL");
});

test("de-duplicates repeated relay paths", () => {
  const merged = mergeCortexFiles(
    [],
    [
      { path: "relay/x.md", content: "first" },
      { path: "relay/x.md", content: "second" },
    ],
  );
  assert.equal(merged.length, 1);
  assert.equal(merged[0].content, "first");
});
