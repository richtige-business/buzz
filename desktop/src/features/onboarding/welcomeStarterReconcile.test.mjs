import assert from "node:assert/strict";
import test from "node:test";

import {
  SUPERSEDED_STARTER_NAMES,
  starterIdentityUpdate,
} from "./welcomeStarterReconcile.ts";

const starter = {
  name: "Research",
  personaId: "builtin:honey",
  role: "teammate",
  systemPrompt: "You are Research.",
};
const OLD_PROMPT = "You are Honey, a friendly helper.";

test("a record still holding the old built-in identity converges", () => {
  const update = starterIdentityUpdate(
    { name: "Honey", systemPrompt: OLD_PROMPT },
    starter,
    SUPERSEDED_STARTER_NAMES,
    [OLD_PROMPT],
  );
  assert.deepEqual(update, {
    name: "Research",
    systemPrompt: "You are Research.",
  });
});

test("a user-renamed agent keeps its name", () => {
  const update = starterIdentityUpdate(
    { name: "My Assistant", systemPrompt: OLD_PROMPT },
    starter,
    SUPERSEDED_STARTER_NAMES,
    [OLD_PROMPT],
  );
  assert.deepEqual(update, { systemPrompt: "You are Research." });
});

test("a user-edited prompt is never overwritten", () => {
  const update = starterIdentityUpdate(
    { name: "Honey", systemPrompt: "My own instructions." },
    starter,
    SUPERSEDED_STARTER_NAMES,
    [OLD_PROMPT],
  );
  assert.deepEqual(update, { name: "Research" });
});

test("reconciling an already-converged record is a no-op", () => {
  const update = starterIdentityUpdate(
    { name: "Research", systemPrompt: "You are Research." },
    starter,
    SUPERSEDED_STARTER_NAMES,
    [OLD_PROMPT],
  );
  assert.equal(update, null, "must not write to the relay on every app start");
});
