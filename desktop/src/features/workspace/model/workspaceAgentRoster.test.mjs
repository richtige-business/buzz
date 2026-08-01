import assert from "node:assert/strict";
import test from "node:test";

import { CONDUCTOR_TONE } from "./agentTone.ts";
import { buildWorkspaceRoster } from "./workspaceAgentRoster.ts";

const agent = (personaId, name, over = {}) => ({
  pubkey: `pk-${personaId}`,
  name,
  personaId,
  teamId: "builtin-team:welcome",
  relayUrl: "wss://relay.example",
  status: "running",
  ...over,
});

const TEAM = [
  agent("builtin:fizz", "Conductor"),
  agent("builtin:honey", "Research"),
  agent("builtin:bumble", "Builder"),
];

test("the roster is in starter order with the conductor first", () => {
  const roster = buildWorkspaceRoster(TEAM, "wss://relay.example");
  assert.deepEqual(
    roster.map((a) => a.id),
    ["builtin:fizz", "builtin:honey", "builtin:bumble"],
  );
  assert.equal(roster[0].conductor, true);
  assert.equal(roster[0].tone, CONDUCTOR_TONE);
  assert.equal(roster[1].conductor, false);
});

test("an incomplete team yields an empty roster, never a partial one", () => {
  assert.deepEqual(
    buildWorkspaceRoster(TEAM.slice(0, 2), "wss://relay.example"),
    [],
  );
});

test("agents on another relay are excluded", () => {
  assert.deepEqual(buildWorkspaceRoster(TEAM, "wss://other.example"), []);
});

test("a stopped agent is present but offline", () => {
  const roster = buildWorkspaceRoster(
    [
      TEAM[0],
      TEAM[1],
      agent("builtin:bumble", "Builder", { status: "deployed" }),
    ],
    "wss://relay.example",
  );
  assert.equal(roster.length, 3);
  assert.equal(roster[2].online, false);
  assert.equal(roster[0].online, true);
});
