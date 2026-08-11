import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_BUFFERED_LINE_BYTES,
  NdjsonFramer,
  NdjsonFramerOverflowError,
  parseFrames,
} from "../src/ndjson-framer.js";

test("push: a single chunk containing one complete line yields that line", () => {
  const framer = new NdjsonFramer();
  const lines = framer.push('{"a":1}\n');
  assert.deepEqual(lines, ['{"a":1}']);
  assert.equal(framer.peekBuffer(), "");
});

test("push: multiple complete messages arriving in one chunk are all returned, in order", () => {
  const framer = new NdjsonFramer();
  const lines = framer.push('{"a":1}\n{"a":2}\n{"a":3}\n');
  assert.deepEqual(lines, ['{"a":1}', '{"a":2}', '{"a":3}']);
});

test("push: a line split across two chunks is only emitted once complete", () => {
  const framer = new NdjsonFramer();
  const first = framer.push('{"a":1,"b":"hel');
  assert.deepEqual(first, [], "nothing should be emitted for a partial line");
  assert.equal(framer.peekBuffer(), '{"a":1,"b":"hel');

  const second = framer.push('lo"}\n');
  assert.deepEqual(second, ['{"a":1,"b":"hello"}']);
  assert.equal(framer.peekBuffer(), "");
});

test("push: a line split across three chunks reassembles correctly", () => {
  const framer = new NdjsonFramer();
  framer.push('{"x":');
  framer.push("42");
  const lines = framer.push("}\n");
  assert.deepEqual(lines, ['{"x":42}']);
});

test("push: trailing partial line after a complete one is buffered, not emitted", () => {
  const framer = new NdjsonFramer();
  const lines = framer.push('{"a":1}\n{"a":2');
  assert.deepEqual(lines, ['{"a":1}']);
  assert.equal(framer.peekBuffer(), '{"a":2');

  const rest = framer.push("}\n");
  assert.deepEqual(rest, ['{"a":2}']);
});

test("push: blank lines between messages are dropped, not returned as empty strings", () => {
  const framer = new NdjsonFramer();
  const lines = framer.push('{"a":1}\n\n\n{"a":2}\n');
  assert.deepEqual(lines, ['{"a":1}', '{"a":2}']);
});

test("push: CRLF line endings are handled the same as LF", () => {
  const framer = new NdjsonFramer();
  const lines = framer.push('{"a":1}\r\n{"a":2}\r\n');
  assert.deepEqual(lines, ['{"a":1}', '{"a":2}']);
});

test("flush: returns buffered trailing text with no newline (e.g. at process exit)", () => {
  const framer = new NdjsonFramer();
  framer.push('{"a":1}\n{"a":2}');
  const flushed = framer.flush();
  assert.deepEqual(flushed, ['{"a":2}']);
  assert.equal(framer.peekBuffer(), "", "flush must clear the internal buffer");
});

test("flush: returns an empty array when there is nothing buffered", () => {
  const framer = new NdjsonFramer();
  framer.push('{"a":1}\n');
  assert.deepEqual(framer.flush(), []);
});

test("flush: returns an empty array when only whitespace is buffered", () => {
  const framer = new NdjsonFramer();
  framer.push("   \n  ");
  assert.deepEqual(framer.flush(), []);
});

test("realistic multi-event chunk: message.start + two deltas + message.complete in one write", () => {
  const framer = new NdjsonFramer();
  const chunk =
    '{"jsonrpc":"2.0","method":"event","params":{"type":"message.start"}}\n' +
    '{"jsonrpc":"2.0","method":"event","params":{"type":"message.delta","payload":{"text":"Hel"}}}\n' +
    '{"jsonrpc":"2.0","method":"event","params":{"type":"message.delta","payload":{"text":"lo!"}}}\n' +
    '{"jsonrpc":"2.0","method":"event","params":{"type":"message.complete","payload":{"status":"complete","text":"Hello!"}}}\n';
  const lines = framer.push(chunk);
  assert.equal(lines.length, 4);
  const { parsed, errors } = parseFrames(lines);
  assert.equal(errors.length, 0);
  assert.deepEqual(
    parsed.map((f) => (f.value as any).params.type),
    ["message.start", "message.delta", "message.delta", "message.complete"]
  );
});

test("parseFrames: a malformed line is reported as an error, not thrown, and does not block sibling lines", () => {
  const framer = new NdjsonFramer();
  const lines = framer.push('{"a":1}\nnot json at all\n{"a":2}\n');
  assert.equal(lines.length, 3);
  const { parsed, errors } = parseFrames(lines);
  assert.equal(parsed.length, 2);
  assert.equal(errors.length, 1);
  assert.equal(errors[0]!.raw, "not json at all");
  assert.ok(errors[0]!.error instanceof Error);
  assert.deepEqual(
    parsed.map((f) => f.value),
    [{ a: 1 }, { a: 2 }]
  );
});

test("parseFrames: an empty input array parses to no frames and no errors", () => {
  const { parsed, errors } = parseFrames([]);
  assert.deepEqual(parsed, []);
  assert.deepEqual(errors, []);
});

test("push: a very large single-line frame (multi-MB) under the cap is framed correctly, not rejected", () => {
  const framer = new NdjsonFramer();
  // ~4 MiB payload, comfortably under MAX_BUFFERED_LINE_BYTES (16 MiB) —
  // this must succeed, matching the review's callout that large legitimate
  // frames (e.g. a big message.delta payload) must not be starved by the
  // overflow guard.
  const bigText = "x".repeat(4 * 1024 * 1024);
  const line = JSON.stringify({ type: "message.delta", payload: { text: bigText } });
  const lines = framer.push(line + "\n");
  assert.equal(lines.length, 1);
  const { parsed, errors } = parseFrames(lines);
  assert.equal(errors.length, 0);
  assert.equal((parsed[0]!.value as any).payload.text.length, bigText.length);
});

test("push: a partial line that never terminates and exceeds the cap throws NdjsonFramerOverflowError", () => {
  const framer = new NdjsonFramer();
  // Feed chunks with no newline until the buffered partial line exceeds the
  // cap — simulating a wedged/misbehaving peer that has stopped
  // terminating lines. Must throw rather than growing the buffer forever.
  const chunkSize = 1024 * 1024; // 1 MiB per chunk
  const chunk = "x".repeat(chunkSize);
  assert.throws(
    () => {
      // MAX_BUFFERED_LINE_BYTES (16 MiB) / 1 MiB + a couple extra chunks to
      // be sure we cross the threshold within this loop.
      const iterations = Math.ceil(MAX_BUFFERED_LINE_BYTES / chunkSize) + 2;
      for (let i = 0; i < iterations; i++) {
        framer.push(chunk);
      }
    },
    (err: unknown) => {
      assert.ok(err instanceof NdjsonFramerOverflowError);
      assert.match((err as Error).message, /exceeded/i);
      return true;
    }
  );
});

test("push: after an overflow throw, the internal buffer is cleared (does not keep re-throwing on unrelated future input)", () => {
  const framer = new NdjsonFramer();
  const chunkSize = 1024 * 1024;
  const chunk = "x".repeat(chunkSize);
  const iterations = Math.ceil(MAX_BUFFERED_LINE_BYTES / chunkSize) + 2;
  assert.throws(() => {
    for (let i = 0; i < iterations; i++) framer.push(chunk);
  }, NdjsonFramerOverflowError);
  assert.equal(framer.peekBuffer(), "");
  // A subsequent, well-formed line must frame normally — the framer is
  // reusable after an overflow, it just lost whatever was mid-flight.
  const lines = framer.push('{"a":1}\n');
  assert.deepEqual(lines, ['{"a":1}']);
});
