import assert from "node:assert/strict";
import test from "node:test";

import {
  reconcileStarter,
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

test("reconcileStarter is a no-op when both records are already converged", () => {
  const result = reconcileStarter(
    {
      displayName: "Research",
      systemPrompt: "You are Research.",
      isBuiltIn: true,
    },
    { name: "Research", systemPrompt: "You are Research." },
    starter,
    SUPERSEDED_STARTER_NAMES,
    [OLD_PROMPT],
  );
  assert.deepEqual(result, { personaUpdate: null, instanceUpdate: null });
});

test("reconcileStarter never rewrites a user-authored persona", () => {
  const result = reconcileStarter(
    { displayName: "Honey", systemPrompt: OLD_PROMPT, isBuiltIn: false },
    { name: "Research", systemPrompt: "You are Research." },
    starter,
    SUPERSEDED_STARTER_NAMES,
    [OLD_PROMPT],
  );
  assert.equal(result.personaUpdate, null);
});

test("reconcileStarter still converges a stale persona on first provisioning, with no instance yet", () => {
  const result = reconcileStarter(
    { displayName: "Honey", systemPrompt: OLD_PROMPT, isBuiltIn: true },
    null,
    starter,
    SUPERSEDED_STARTER_NAMES,
    [OLD_PROMPT],
  );
  assert.deepEqual(result.personaUpdate, {
    name: "Research",
    systemPrompt: "You are Research.",
  });
  assert.equal(result.instanceUpdate, null);
});

test("reconcileStarter decides the persona and the user-renamed instance independently", () => {
  const result = reconcileStarter(
    { displayName: "Honey", systemPrompt: OLD_PROMPT, isBuiltIn: true },
    { name: "My Assistant", systemPrompt: OLD_PROMPT },
    starter,
    SUPERSEDED_STARTER_NAMES,
    [OLD_PROMPT],
  );
  assert.deepEqual(result.personaUpdate, {
    name: "Research",
    systemPrompt: "You are Research.",
  });
  assert.deepEqual(result.instanceUpdate, {
    systemPrompt: "You are Research.",
  });
  assert.equal("name" in result.instanceUpdate, false);
});
