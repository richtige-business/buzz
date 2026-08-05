import assert from "node:assert/strict";
import test from "node:test";

import { CONDUCTOR_PERSONA_ID, WELCOME_TEAM_STARTERS } from "./welcomeGuide.ts";

test("the conductor is the lead and comes first", () => {
  assert.equal(WELCOME_TEAM_STARTERS[0].personaId, CONDUCTOR_PERSONA_ID);
  assert.equal(WELCOME_TEAM_STARTERS[0].role, "lead");
  assert.equal(WELCOME_TEAM_STARTERS[0].name, "Conductor");
});

test("no starter is named after a bee", () => {
  const bees = ["fizz", "honey", "bumble", "bee"];
  for (const starter of WELCOME_TEAM_STARTERS) {
    assert.ok(
      !bees.some((bee) => starter.name.toLowerCase().includes(bee)),
      `${starter.name} still reads as a bee`,
    );
  }
});

test("persona ids are untouched — they are relay coordinates", () => {
  assert.deepEqual(
    WELCOME_TEAM_STARTERS.map((s) => s.personaId),
    ["builtin:fizz", "builtin:bumble", "builtin:honey"],
  );
});

test("every starter carries a distinct prompt that names its role", () => {
  const prompts = WELCOME_TEAM_STARTERS.map((s) => s.systemPrompt);
  assert.equal(new Set(prompts).size, 3, "prompts must differ");
  for (const starter of WELCOME_TEAM_STARTERS) {
    assert.ok(starter.systemPrompt.includes(starter.name));
  }
});

test("no prompt promises Cortex access the runtime does not have", () => {
  for (const starter of WELCOME_TEAM_STARTERS) {
    const prompt = starter.systemPrompt.toLowerCase();
    for (const forbidden of ["cortex", "brain", "vault"]) {
      assert.ok(
        !prompt.includes(forbidden),
        `${starter.name} claims ${forbidden}`,
      );
    }
  }
});
