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
  agent("builtin:bumble", "Research"),
  agent("builtin:honey", "Builder"),
];

test("the roster is in starter order with the conductor first", () => {
  const roster = buildWorkspaceRoster(TEAM, "wss://relay.example");
  assert.deepEqual(
    roster.map((a) => a.id),
    ["pk-builtin:fizz", "pk-builtin:bumble", "pk-builtin:honey"],
  );
  assert.equal(roster[0].conductor, true);
  assert.equal(roster[0].tone, CONDUCTOR_TONE);
  assert.equal(roster[1].conductor, false);
});

test("an incomplete team remains usable", () => {
  assert.deepEqual(
    buildWorkspaceRoster(TEAM.slice(0, 2), "wss://relay.example").map(
      (entry) => entry.id,
    ),
    ["pk-builtin:fizz", "pk-builtin:bumble"],
  );
});

test("agents on another relay are excluded", () => {
  assert.deepEqual(buildWorkspaceRoster(TEAM, "wss://other.example"), []);
});

test("an incomplete Welcome Team still exposes every local managed agent by pubkey", () => {
  const custom = agent("custom:writer", "Writer", {
    pubkey: "pk-custom-writer",
    createdAt: "2026-08-01T10:00:00Z",
  });
  const roster = buildWorkspaceRoster([TEAM[0], custom], "wss://relay.example");

  assert.deepEqual(
    roster.map((entry) => entry.id),
    ["pk-builtin:fizz", "pk-custom-writer"],
  );
});

test("a stopped agent is present but offline", () => {
  const roster = buildWorkspaceRoster(
    [
      TEAM[0],
      TEAM[1],
      agent("builtin:honey", "Builder", { status: "deployed" }),
    ],
    "wss://relay.example",
  );
  assert.equal(roster.length, 3);
  assert.equal(roster[2].online, false);
  assert.equal(roster[0].online, true);
});
