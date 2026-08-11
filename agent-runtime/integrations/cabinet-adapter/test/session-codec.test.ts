import assert from "node:assert/strict";
import { test } from "node:test";
import { deinAgentSessionCodec } from "../src/session-codec.js";

test("round trip: serialize then deserialize preserves the resume id", () => {
  const serialized = deinAgentSessionCodec.serialize({ resumeId: "20260810_153002_5231a0" });
  assert.deepEqual(serialized, { resumeId: "20260810_153002_5231a0" });

  const deserialized = deinAgentSessionCodec.deserialize(serialized);
  assert.deepEqual(deserialized, { resumeId: "20260810_153002_5231a0" });
});

test("round trip through JSON (simulating the codecBlob persistence layer)", () => {
  const serialized = deinAgentSessionCodec.serialize({ resumeId: "20260810_153002_deadbe" });
  const roundTripped = JSON.parse(JSON.stringify(serialized));
  const deserialized = deinAgentSessionCodec.deserialize(roundTripped);
  assert.deepEqual(deserialized, { resumeId: "20260810_153002_deadbe" });
});

test("serialize: trims surrounding whitespace on the resume id", () => {
  const serialized = deinAgentSessionCodec.serialize({ resumeId: "  spaced-id  " });
  assert.deepEqual(serialized, { resumeId: "spaced-id" });
});

test("serialize: returns null when resumeId is missing", () => {
  assert.equal(deinAgentSessionCodec.serialize({}), null);
});

test("serialize: returns null when resumeId is not a string", () => {
  assert.equal(deinAgentSessionCodec.serialize({ resumeId: 42 as unknown as string }), null);
});

test("serialize: returns null when resumeId is an empty/whitespace-only string", () => {
  assert.equal(deinAgentSessionCodec.serialize({ resumeId: "   " }), null);
});

test("deserialize: returns null for null input (turn 1 has no prior session)", () => {
  assert.equal(deinAgentSessionCodec.deserialize(null), null);
});

test("deserialize: returns null for non-object input", () => {
  assert.equal(deinAgentSessionCodec.deserialize("20260810_153002_5231a0"), null);
  assert.equal(deinAgentSessionCodec.deserialize(42), null);
});

test("deserialize: returns null when the object has no usable resumeId field", () => {
  assert.equal(deinAgentSessionCodec.deserialize({ somethingElse: true }), null);
});

test("deserialize: ignores unrelated extra fields (forward-compat with a richer future codec)", () => {
  const result = deinAgentSessionCodec.deserialize({
    resumeId: "20260810_153002_5231a0",
    futureField: 123,
  });
  assert.deepEqual(result, { resumeId: "20260810_153002_5231a0" });
});

test("getDisplayId: renders the last 8 chars with the runtime label (the random suffix, not the shared date prefix)", () => {
  const id = deinAgentSessionCodec.getDisplayId?.({ resumeId: "20260810_153002_5231a0" });
  assert.equal(id, "dein agent · 2_5231a0");
});

test("getDisplayId: falls back to the whole id when it is shorter than 8 chars", () => {
  const id = deinAgentSessionCodec.getDisplayId?.({ resumeId: "abcd" });
  assert.equal(id, "dein agent · abcd");
});

test("getDisplayId: returns null when there is no resumeId", () => {
  assert.equal(deinAgentSessionCodec.getDisplayId?.({}), null);
});
