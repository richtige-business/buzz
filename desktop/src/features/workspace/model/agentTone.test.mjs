import assert from "node:assert/strict";
import test from "node:test";

import { CONDUCTOR_TONE, agentTone } from "./agentTone.ts";

test("the conductor always takes the reference purple", () => {
  assert.equal(agentTone("builtin:fizz", true), CONDUCTOR_TONE);
  assert.equal(agentTone("anything-at-all", true), CONDUCTOR_TONE);
});

test("a non-conductor never takes the conductor tone", () => {
  for (const id of ["builtin:honey", "builtin:bumble", "custom:x", "b"]) {
    assert.notEqual(agentTone(id, false), CONDUCTOR_TONE);
  }
});

test("derivation is stable for the same persona id", () => {
  assert.equal(
    agentTone("builtin:honey", false),
    agentTone("builtin:honey", false),
  );
});

test("the welcome team's two specialists get distinct tones", () => {
  assert.notEqual(
    agentTone("builtin:honey", false),
    agentTone("builtin:bumble", false),
  );
});

test("the reference's named roles keep the tones it assigned them", () => {
  // The reference assigns by role: Research is #5d9eb5, Builder is #7aa276.
  // builtin:bumble holds Research and builtin:honey holds Builder.
  assert.equal(agentTone("builtin:bumble", false), "#5d9eb5");
  assert.equal(agentTone("builtin:honey", false), "#7aa276");
});
