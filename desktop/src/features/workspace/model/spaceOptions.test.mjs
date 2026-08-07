import assert from "node:assert/strict";
import test from "node:test";

import { spaceOptions } from "./spaceOptions.ts";

const communities = [
  { id: "a", name: "hmrl", relayUrl: "wss://relay.hmrl.dev" },
  { id: "b", name: "", relayUrl: "wss://relay.example.org" },
];

test("an unnamed Space falls back to its relay host", () => {
  const options = spaceOptions(communities, "a");
  assert.equal(options[0].label, "hmrl");
  assert.equal(options[1].label, "relay.example.org");
});

test("exactly one option is active", () => {
  assert.deepEqual(
    spaceOptions(communities, "a").map((o) => o.isActive),
    [true, false],
  );
});

test("an unknown active id marks nothing active rather than throwing", () => {
  assert.equal(
    spaceOptions(communities, "missing").some((o) => o.isActive),
    false,
  );
});

test("a malformed relay url degrades to the raw string", () => {
  const options = spaceOptions(
    [{ id: "c", name: "", relayUrl: "not a url" }],
    "c",
  );
  assert.equal(options[0].label, "not a url");
});

test("no communities yields no options", () => {
  assert.deepEqual(spaceOptions([], null), []);
});
