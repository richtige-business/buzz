import assert from "node:assert/strict";
import test from "node:test";

import {
  reconcileStarter,
  starterIdentityUpdate,
  starterPersonaUpdateInput,
  SUPERSEDED_STARTER_NAMES,
  SUPERSEDED_STARTER_PROMPTS,
} from "./welcomeStarterReconcile.ts";
import { WELCOME_TEAM_STARTERS } from "./welcomeGuide.ts";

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

// The tests above use a synthetic old prompt that is, by construction, always
// in the superseded list — so they cannot catch the list being wrong. These
// three feed the prompt a real install actually holds: the Rust seed each
// starter shipped with.
for (const [index, starterDefinition] of WELCOME_TEAM_STARTERS.entries()) {
  test(`${starterDefinition.name} converges off the real bee prompt it shipped with`, () => {
    const beePrompt = SUPERSEDED_STARTER_PROMPTS[index];
    assert.equal(
      typeof beePrompt,
      "string",
      "every starter must have its shipped prompt listed as superseded",
    );
    const update = starterIdentityUpdate(
      { name: SUPERSEDED_STARTER_NAMES[index], systemPrompt: beePrompt },
      starterDefinition,
      SUPERSEDED_STARTER_NAMES,
      SUPERSEDED_STARTER_PROMPTS,
    );
    assert.deepEqual(update, {
      name: starterDefinition.name,
      systemPrompt: starterDefinition.systemPrompt,
    });
  });
}

test("a starter reconciled twice stops writing once it holds the new prompt", () => {
  const [conductor] = WELCOME_TEAM_STARTERS;
  const update = starterIdentityUpdate(
    { name: conductor.name, systemPrompt: conductor.systemPrompt },
    conductor,
    SUPERSEDED_STARTER_NAMES,
    SUPERSEDED_STARTER_PROMPTS,
  );
  assert.equal(update, null);
});

test("reconciliation preserves the avatar, runtime and name pool it does not change", () => {
  const persona = {
    id: "builtin:fizz",
    displayName: "Fizz",
    avatarUrl: "data:image/png;base64,AAAA",
    systemPrompt: SUPERSEDED_STARTER_PROMPTS[0],
    runtime: "claude",
    model: "opus",
    provider: "anthropic",
    namePool: ["Nectar", "Comet", "Bramble"],
    isBuiltIn: true,
  };
  const [conductor] = WELCOME_TEAM_STARTERS;
  const { personaUpdate } = reconcileStarter(
    persona,
    null,
    conductor,
    SUPERSEDED_STARTER_NAMES,
    SUPERSEDED_STARTER_PROMPTS,
  );
  assert.notEqual(personaUpdate, null);

  const input = starterPersonaUpdateInput(persona, personaUpdate);
  assert.deepEqual(input, {
    id: "builtin:fizz",
    displayName: "Conductor",
    systemPrompt: conductor.systemPrompt,
    avatarUrl: "data:image/png;base64,AAAA",
    runtime: "claude",
    model: "opus",
    provider: "anthropic",
    namePool: ["Nectar", "Comet", "Bramble"],
  });
});

test("a persona with no avatar or runtime is not given empty ones", () => {
  const persona = {
    id: "builtin:honey",
    displayName: "Honey",
    avatarUrl: null,
    systemPrompt: SUPERSEDED_STARTER_PROMPTS[1],
    runtime: null,
    model: null,
    provider: null,
    namePool: [],
    isBuiltIn: true,
  };
  const input = starterPersonaUpdateInput(persona, { name: "Research" });
  assert.equal(input.avatarUrl, undefined);
  assert.equal(input.runtime, undefined);
  assert.equal(input.model, undefined);
  assert.equal(input.provider, undefined);
  assert.equal(input.systemPrompt, SUPERSEDED_STARTER_PROMPTS[1]);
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
