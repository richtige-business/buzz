# Workspace Agent Wiring Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the workspace's five-agent mock roster with Buzz's real Welcome Team, renamed to Conductor, Research and Builder with matching system prompts, and draw agents as orbs instead of bees.

**Architecture:** One hook, `useWorkspaceAgents()`, becomes the single source of the workspace roster. It reads `listManagedAgents()`, filters to the Welcome Team on the active relay through the existing `pickWelcomeTeamStarterAgentForRelay`, and maps each `ManagedAgent` to a view model whose orb tint is derived from its persona ID rather than authored. Identity, names and prompts live in `WELCOME_TEAM_STARTERS`; a reconciliation step converges existing personas and instances on that definition.

**Tech Stack:** React 19, TanStack Router, TypeScript, Tauri 2, Node test runner (`node --test`, `.test.mjs` importing `.ts` directly), Playwright, Biome.

## Global Constraints

- Design source of truth: `2026-08-01-workspace-agent-wiring-design.md`. Do not re-decide anything it settles.
- Persona IDs never change. `builtin:fizz`, `builtin:honey`, `builtin:bumble` stay exactly as they are — they are `kind:30175` NIP-33 coordinates on the relay.
- `shared/ui/buzz-logo/FlappingBee.tsx` is not touched. It is the Buzz logo, not an agent.
- System prompts must not mention Cortex, Brains or a vault. The agents have no Cortex access this cycle.
- Failing test first, then implementation. Run tests with `pnpm test` from `desktop/`.
- Biome formatting; rem-only text sizing; files stay under 1000 lines.
- Never key an agent lookup on its display name. Names change; persona IDs do not.
- Commit after each task.

## File map

| Area | Files | Responsibility |
| --- | --- | --- |
| Tint | `features/workspace/model/agentTone.ts` (new) | Derive a stable orb tint from a persona ID. |
| Identity | `features/onboarding/welcomeGuide.ts` | Starter names, prompts, reconciliation. |
| Roster | `features/workspace/model/useWorkspaceAgents.ts` (new) | The workspace's only agent source. |
| Mock | `features/workspace/model/workspaceAgents.ts` | Shrinks to the view-model type; the array is deleted. |
| Surfaces | `WorkspaceAgentBar.tsx`, `WorkspaceSurfaceBars.tsx`, `HomeDashboard.tsx`, `SpacesDashboard.tsx` | Consume the hook, render empty states. |
| De-beeing | `onboarding/ui/WelcomeKickoffStage.tsx`, `CommunityOnboardingFlow.tsx`, `welcomeCanvas.ts` | Orbs keyed by persona ID. |

---

### Task 1: Derive the orb tint from the persona ID

**Files:**
- Create: `desktop/src/features/workspace/model/agentTone.ts`
- Test: `desktop/src/features/workspace/model/agentTone.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: `agentTone(personaId: string, conductor: boolean): string`, `CONDUCTOR_TONE: string`.

- [ ] **Step 1: Write the failing test**

```js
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
  assert.equal(agentTone("builtin:honey", false), agentTone("builtin:honey", false));
});

test("the welcome team's two specialists get distinct tones", () => {
  assert.notEqual(agentTone("builtin:honey", false), agentTone("builtin:bumble", false));
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `cd desktop && pnpm test`
Expected: FAIL — `Cannot find module './agentTone.ts'`.

- [ ] **Step 3: Implement**

```ts
/**
 * Orb tints, transferred from the design reference (`workspace-pages-v5.html`).
 *
 * The reference assigns a tone per role, so the agents it names take theirs by
 * definition. Anything it does not name — a user-created agent — derives a
 * stable tone from its persona ID instead, so nobody has to pick a colour.
 */

/** The reference's conductor purple. Reserved — no specialist may take it. */
export const CONDUCTOR_TONE = "#9270b7";

/** The reference's own per-role assignments for the starter team. */
const REFERENCE_TONES: Partial<Record<string, string>> = {
  "builtin:honey": "#5d9eb5",
  "builtin:bumble": "#7aa276",
};

/** Fallback pool for agents the reference never named. */
const SPECIALIST_TONES = ["#5d9eb5", "#b27692", "#7aa276", "#ba8c58"] as const;

export function agentTone(personaId: string, conductor: boolean): string {
  if (conductor) {
    return CONDUCTOR_TONE;
  }
  const assigned = REFERENCE_TONES[personaId];
  if (assigned) {
    return assigned;
  }
  let hash = 2166136261;
  for (let i = 0; i < personaId.length; i += 1) {
    hash ^= personaId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return SPECIALIST_TONES[Math.abs(hash) % SPECIALIST_TONES.length];
}
```

The explicit assignments are not a shortcut around a hard hash — they are the
requirement. `workspace-pages-v5.html` carries `data-name="Research"` with
`--tone:#5d9eb5` and `data-name="Builder"` with `--tone:#7aa276`. A pure hash
would also fail here regardless: `builtin:honey` and `builtin:bumble` collide
in four buckets under both a 31-polynomial and FNV-1a, and picking a hash that
separates those two particular strings is fitting the function to the test.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `cd desktop && pnpm test`
Expected: PASS, including the assignment test. If a *new* persona ID ever
collides in the fallback pool, add it to `REFERENCE_TONES` with the tone the
design intends. Never extend the palette with a colour the reference does not
define, and never weaken the distinctness assertion.

- [ ] **Step 5: Commit**

```bash
git add desktop/src/features/workspace/model/agentTone.ts desktop/src/features/workspace/model/agentTone.test.mjs
git commit -m "feat(workspace): derive agent orb tint from persona id"
```

---

### Task 2: Name and describe the three starters

**Files:**
- Modify: `desktop/src/features/onboarding/welcomeGuide.ts:24-45`
- Test: `desktop/src/features/onboarding/welcomeStarters.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: `WelcomeTeamStarterDefinition` gains `systemPrompt: string`; `WELCOME_TEAM_STARTERS` entries are renamed; `CONDUCTOR_PERSONA_ID: string`.

- [ ] **Step 1: Write the failing test**

```js
import assert from "node:assert/strict";
import test from "node:test";

import {
  CONDUCTOR_PERSONA_ID,
  WELCOME_TEAM_STARTERS,
} from "./welcomeGuide.ts";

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
    ["builtin:fizz", "builtin:honey", "builtin:bumble"],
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
      assert.ok(!prompt.includes(forbidden), `${starter.name} claims ${forbidden}`);
    }
  }
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `cd desktop && pnpm test`
Expected: FAIL — `CONDUCTOR_PERSONA_ID` is not exported and `WELCOME_TEAM_STARTERS[0].name` is still `"Fizz"`.

- [ ] **Step 3: Implement**

Replace the `WelcomeTeamStarterDefinition` type and `WELCOME_TEAM_STARTERS` const at `welcomeGuide.ts:36-45`:

```ts
export type WelcomeTeamStarterDefinition = Readonly<{
  name: string;
  personaId: string;
  role: WelcomeTeamRole;
  systemPrompt: string;
}>;

/**
 * Stable identities used to provision the Rust-seeded Welcome Team.
 *
 * The persona IDs are NIP-33 coordinates (`30175:<owner>:<id>`) and never
 * change. Names and prompts do — this array is their single definition, read
 * by provisioning, reconciliation and the workspace roster alike.
 *
 * The roles are the three affordances Home's prompt tiles already offer.
 * Prompts describe the role and the team only: these agents have no knowledge
 * retrieval this cycle, and a prompt that claims otherwise produces exactly
 * the hollow behaviour this change exists to remove.
 */
export const WELCOME_TEAM_STARTERS = [
  {
    name: "Conductor",
    personaId: "builtin:fizz",
    role: "lead",
    systemPrompt:
      "You are Conductor, the lead agent of this workspace and its primary voice. " +
      "You work alongside Research, who searches and synthesises sources, and Builder, " +
      "who works in repositories and files. Answer directly when you can. When a request " +
      "clearly belongs to one of them, say which one and why before handing it over. " +
      "Keep replies concise and concrete, and never claim work you have not done.",
  },
  {
    name: "Research",
    personaId: "builtin:honey",
    role: "teammate",
    systemPrompt:
      "You are Research. You find, compare and synthesise sources for this workspace. " +
      "Report what you actually found, cite where each claim came from, and state plainly " +
      "when the evidence is thin or absent rather than filling the gap. Prefer a short " +
      "answer with sources over a long one without.",
  },
  {
    name: "Builder",
    personaId: "builtin:bumble",
    role: "teammate",
    systemPrompt:
      "You are Builder. You work in repositories and files: writing code, running commands " +
      "and producing artefacts. Read before you edit, make the smallest change that does the " +
      "job, and match the surrounding style. Run the tests and report the real result — " +
      "if something fails, say so with the output rather than describing it as done.",
  },
] as const satisfies readonly WelcomeTeamStarterDefinition[];

/** The lead. Its orb is the conductor's, and the other two respond only to it. */
export const CONDUCTOR_PERSONA_ID = WELCOME_TEAM_STARTERS[0].personaId;
```

Then update the two existing consumers of the old name in the same file:
- `WELCOME_GUIDE_AGENT_NAME` at line 23 becomes `"Conductor"`.
- `WELCOME_GUIDE_INTRO_MESSAGE` at line 31 opens `"Hi, I'm Conductor. Welcome to deins."` instead of naming Fizz and Buzz.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `cd desktop && pnpm test`
Expected: PASS.

- [ ] **Step 5: Fix the name-keyed lookups this rename breaks**

Two maps are keyed by display name and would silently render nothing:

In `desktop/src/features/agents/lib/useBotRecents.ts:10`:

```ts
export const DEFAULT_PERSONA_NAMES = ["Conductor", "Research", "Builder"] as const;
```

In `desktop/src/features/onboarding/welcomeCanvas.ts:5`, replace the sentence naming the three bees with:

```
This private channel is your home base for getting oriented. Conductor, Research and Builder can help you learn the app, troubleshoot setup, and work through something you are building.
```

- [ ] **Step 6: Verify nothing still looks the starters up by name**

Run: `cd desktop && grep -rn '"Fizz"\|"Honey"\|"Bumble"' src/ --include="*.ts" --include="*.tsx" | grep -v "\.test\."`
Expected: no output. Any hit is a name-keyed lookup that must move to `personaId`.

- [ ] **Step 7: Commit**

```bash
git add desktop/src/features/onboarding/welcomeGuide.ts desktop/src/features/onboarding/welcomeCanvas.ts desktop/src/features/onboarding/welcomeStarters.test.mjs desktop/src/features/agents/lib/useBotRecents.ts
git commit -m "feat(agents): name the starter team Conductor, Research and Builder"
```

---

### Task 3: Converge existing personas and instances on the definition

Without this, only fresh installs get the new identity. Everyone already past onboarding keeps three agents called Fizz, Honey and Bumble while the workspace claims to show a Conductor.

**Files:**
- Create: `desktop/src/features/onboarding/welcomeStarterReconcile.ts`
- Test: `desktop/src/features/onboarding/welcomeStarterReconcile.test.mjs`
- Modify: `desktop/src/features/onboarding/welcomeGuide.ts` (call it from `ensureWelcomeTeam`)

**Interfaces:**
- Consumes: `WELCOME_TEAM_STARTERS`, `WelcomeTeamStarterDefinition` (Task 2).
- Produces:
  - `starterIdentityUpdate(current: {name: string; systemPrompt: string | null}, starter: WelcomeTeamStarterDefinition, supersededNames: readonly string[], supersededPrompts: readonly string[]): {name?: string; systemPrompt?: string} | null`
  - `SUPERSEDED_STARTER_NAMES: readonly string[]`

- [ ] **Step 1: Write the failing test**

```js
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
  assert.deepEqual(update, { name: "Research", systemPrompt: "You are Research." });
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
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `cd desktop && pnpm test`
Expected: FAIL — `Cannot find module './welcomeStarterReconcile.ts'`.

- [ ] **Step 3: Implement**

```ts
import type { WelcomeTeamStarterDefinition } from "./welcomeGuide.ts";

/**
 * Display names the built-in starters shipped with before this cycle. A record
 * still holding one of these was never renamed by its user, so converging it is
 * safe; anything else is a user edit and is left alone.
 */
export const SUPERSEDED_STARTER_NAMES = ["Fizz", "Honey", "Bumble", "Kit"] as const;

/**
 * The name and prompt changes needed to bring one starter record onto the
 * current definition, or `null` when it already matches.
 *
 * Returning `null` for a converged record is what keeps this idempotent:
 * writing a persona republishes its kind:30175 event, so an unconditional
 * write would hit the relay on every app start.
 */
export function starterIdentityUpdate(
  current: { name: string; systemPrompt: string | null },
  starter: WelcomeTeamStarterDefinition,
  supersededNames: readonly string[],
  supersededPrompts: readonly string[],
): { name?: string; systemPrompt?: string } | null {
  const update: { name?: string; systemPrompt?: string } = {};

  const nameIsOurs =
    current.name === starter.name || supersededNames.includes(current.name);
  if (nameIsOurs && current.name !== starter.name) {
    update.name = starter.name;
  }

  const currentPrompt = current.systemPrompt ?? "";
  const promptIsOurs =
    currentPrompt === starter.systemPrompt ||
    supersededPrompts.includes(currentPrompt) ||
    currentPrompt === "";
  if (promptIsOurs && currentPrompt !== starter.systemPrompt) {
    update.systemPrompt = starter.systemPrompt;
  }

  return Object.keys(update).length > 0 ? update : null;
}
```

- [ ] **Step 4: Run the test and confirm it passes**

Run: `cd desktop && pnpm test`
Expected: PASS.

- [ ] **Step 5: Call it from `ensureWelcomeTeam`, persona first**

In `welcomeGuide.ts`, inside the `for (const starter of WELCOME_TEAM_STARTERS)` loop that begins at line 287, immediately after `const persona = personasById.get(starter.personaId)` and its null guard, converge the persona before the instance:

```ts
if (persona.isBuiltIn) {
  const personaUpdate = starterIdentityUpdate(
    { name: persona.displayName, systemPrompt: persona.systemPrompt },
    starter,
    SUPERSEDED_STARTER_NAMES,
    [LEGACY_WELCOME_GUIDE_SYSTEM_PROMPT],
  );
  if (personaUpdate) {
    await updatePersona({
      id: persona.id,
      ...(personaUpdate.name ? { displayName: personaUpdate.name } : {}),
      ...(personaUpdate.systemPrompt
        ? { systemPrompt: personaUpdate.systemPrompt }
        : {}),
    });
  }
}
```

Then, in the `if (existing)` branch, apply the same guard to the instance alongside the existing runtime check, merging both into one `updateManagedAgent` call so a starter is written at most once.

Import `updatePersona` from `@/shared/api/tauriPersonas` and the two reconcile exports from `./welcomeStarterReconcile.ts`.

- [ ] **Step 6: Run the full suite**

Run: `cd desktop && pnpm test`
Expected: PASS, including the existing `welcomeGuide` suites.

- [ ] **Step 7: Commit**

```bash
git add desktop/src/features/onboarding/welcomeStarterReconcile.ts desktop/src/features/onboarding/welcomeStarterReconcile.test.mjs desktop/src/features/onboarding/welcomeGuide.ts
git commit -m "feat(agents): converge existing starters on the current identity"
```

---

### Task 4: Build the real roster

**Files:**
- Create: `desktop/src/features/workspace/model/workspaceAgentRoster.ts`
- Test: `desktop/src/features/workspace/model/workspaceAgentRoster.test.mjs`

**Do not touch `workspaceAgents.ts` in this task.** It still exports the mock,
and `HomeDashboard`, `SpacesDashboard` and `WorkspaceAgentBar` still import it
until Task 5. Deleting the mock here would leave the branch uncompilable
between the two tasks. `workspaceAgentRoster.ts` owns both the `WorkspaceAgent`
type and the builder; Task 5 rewires the consumers and deletes
`workspaceAgents.ts` entirely.

**Interfaces:**
- Consumes: `agentTone` (Task 1), `WELCOME_TEAM_STARTERS` / `CONDUCTOR_PERSONA_ID` (Task 2), `pickWelcomeTeamStarterAgentForRelay` (existing), `ManagedAgent` (`shared/api/types`).
- Produces:
  - `type WorkspaceAgent = { id: string; pubkey: string; name: string; tone: string; online: boolean; conductor: boolean }`
  - `buildWorkspaceRoster(agents: readonly ManagedAgent[], relayUrl: string | null): readonly WorkspaceAgent[]`

`id` is the **persona ID**, not the pubkey: it is stable across relays and reinstalls, so the shell's persisted `activeAgentId` survives both. `pubkey` carries the instance identity for operations.

- [ ] **Step 1: Write the failing test**

```js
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
  assert.deepEqual(roster.map((a) => a.id), [
    "builtin:fizz",
    "builtin:honey",
    "builtin:bumble",
  ]);
  assert.equal(roster[0].conductor, true);
  assert.equal(roster[0].tone, CONDUCTOR_TONE);
  assert.equal(roster[1].conductor, false);
});

test("an incomplete team yields an empty roster, never a partial one", () => {
  assert.deepEqual(buildWorkspaceRoster(TEAM.slice(0, 2), "wss://relay.example"), []);
});

test("agents on another relay are excluded", () => {
  assert.deepEqual(buildWorkspaceRoster(TEAM, "wss://other.example"), []);
});

test("a stopped agent is present but offline", () => {
  const roster = buildWorkspaceRoster(
    [TEAM[0], TEAM[1], agent("builtin:bumble", "Builder", { status: "deployed" })],
    "wss://relay.example",
  );
  assert.equal(roster.length, 3);
  assert.equal(roster[2].online, false);
  assert.equal(roster[0].online, true);
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `cd desktop && pnpm test`
Expected: FAIL — `Cannot find module './workspaceAgentRoster.ts'`.

- [ ] **Step 3: Implement**

```ts
import {
  CONDUCTOR_PERSONA_ID,
  WELCOME_TEAM_STARTERS,
  pickWelcomeTeamStarterAgentForRelay,
} from "@/features/onboarding/welcomeGuide";
import type { ManagedAgent } from "@/shared/api/types";

import { agentTone } from "./agentTone.ts";

/** One agent as the workspace surfaces render it. */
export type WorkspaceAgent = {
  /** Persona ID — stable across relays and reinstalls, so selection survives both. */
  id: string;
  /** Managed-agent identity, for operations against the instance. */
  pubkey: string;
  name: string;
  /** Galaxy-orb tint, derived from the persona ID. Never authored. */
  tone: string;
  online: boolean;
  conductor: boolean;
};

/**
 * The workspace roster: the Welcome Team, on the active relay, in starter order.
 *
 * An incomplete team returns nothing rather than a partial roster — a workspace
 * missing its conductor is the empty state, not a degraded one.
 */
export function buildWorkspaceRoster(
  agents: readonly ManagedAgent[],
  relayUrl: string | null,
): readonly WorkspaceAgent[] {
  const resolved = WELCOME_TEAM_STARTERS.map((starter) => {
    const agent = pickWelcomeTeamStarterAgentForRelay(
      [...agents],
      starter,
      relayUrl,
    );
    if (!agent) {
      return null;
    }
    const conductor = starter.personaId === CONDUCTOR_PERSONA_ID;
    return {
      id: starter.personaId,
      pubkey: agent.pubkey,
      name: agent.name || starter.name,
      tone: agentTone(starter.personaId, conductor),
      online: agent.status === "running",
      conductor,
    } satisfies WorkspaceAgent;
  });

  return resolved.every((entry) => entry !== null)
    ? (resolved as WorkspaceAgent[])
    : [];
}
```

- [ ] **Step 4: Run the test and typecheck**

Run: `cd desktop && pnpm test && pnpm typecheck`
Expected: both PASS. This task is purely additive — nothing imports the new
module yet, and `workspaceAgents.ts` is untouched, so the branch still builds.
A typecheck failure here means the mock was edited; revert that part.

- [ ] **Step 5: Commit**

```bash
git add desktop/src/features/workspace/model/workspaceAgentRoster.ts desktop/src/features/workspace/model/workspaceAgentRoster.test.mjs
git commit -m "feat(workspace): build the agent roster from real managed agents"
```

---

### Task 5: Serve the roster to the surfaces

**Files:**
- Create: `desktop/src/features/workspace/model/useWorkspaceAgents.ts`
- Modify: `desktop/src/features/workspace/ui/WorkspaceAgentBar.tsx:24-40`
- Modify: `desktop/src/features/workspace/ui/dashboard/HomeDashboard.tsx:11,56-58`
- Modify: `desktop/src/features/workspace/ui/dashboard/SpacesDashboard.tsx:5-8,48-56`

**Interfaces:**
- Consumes: `buildWorkspaceRoster` (Task 4), `listManagedAgents` (`@/shared/api/tauri`).
- Produces: `useWorkspaceAgents(): { agents: readonly WorkspaceAgent[]; conductor: WorkspaceAgent | null; reload: () => void }`.

- [ ] **Step 1: Write the hook**

```ts
import * as React from "react";

import { listManagedAgents } from "@/shared/api/tauri";
import { useRelayOrigin } from "@/shared/lib/useRelayOrigin";

import { buildWorkspaceRoster } from "./workspaceAgentRoster.ts";
import type { WorkspaceAgent } from "./workspaceAgents.ts";

/**
 * The workspace's only agent source.
 *
 * Managed agents are local records, so the roster is present on first paint or
 * genuinely absent — there is no loading state to render.
 */
export function useWorkspaceAgents() {
  const relayUrl = useRelayOrigin();
  const [agents, setAgents] = React.useState<readonly WorkspaceAgent[]>([]);
  const [nonce, setNonce] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    void listManagedAgents()
      .then((managed) => {
        if (!cancelled) {
          setAgents(buildWorkspaceRoster(managed, relayUrl));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAgents([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [relayUrl, nonce]);

  return React.useMemo(
    () => ({
      agents,
      conductor: agents.find((agent) => agent.conductor) ?? null,
      reload: () => setNonce((n) => n + 1),
    }),
    [agents],
  );
}
```

`useRelayOrigin(): string | null` at `shared/lib/useRelayOrigin.ts:18` is the existing accessor — verified. Do not add a second source of the relay URL.

- [ ] **Step 2: Point the agent bar at the hook**

In `WorkspaceAgentBar.tsx`, delete the `WORKSPACE_AGENTS` import and the `agents = WORKSPACE_AGENTS` default. The prop becomes required:

```ts
type WorkspaceAgentBarProps = {
  activeAgentId: string;
  agents: readonly WorkspaceAgent[];
  onAddAgent: () => void;
  onSelectAgent: (agentId: string) => void;
};
```

The existing `const [conductor, ...specialists] = agents;` already does the right thing — starter order guarantees the conductor is first.

In `WorkspaceSurfaceBars.tsx`, call the hook and pass `agents={agents}`.

- [ ] **Step 3: Point Home at the hook**

In `HomeDashboard.tsx`, replace the `findWorkspaceAgent` import and its use at lines 56-58:

```ts
const { activeAgentId, startChat } = useWorkspaceShell();
const { agents, conductor } = useWorkspaceAgents();
const agent = agents.find((entry) => entry.id === activeAgentId) ?? conductor;
const tone = agent?.tone ?? CONDUCTOR_TONE;
```

At line 149, `{agent?.name ?? "Personal Conductor"}` becomes `{agent?.name ?? "Conductor"}`.

- [ ] **Step 4: Point Spaces at the hook**

In `SpacesDashboard.tsx`, replace the `WORKSPACE_AGENTS` / `CONDUCTOR_AGENT_ID` imports and lines 50-56:

```ts
const { agents, conductor } = useWorkspaceAgents();
const tone = conductor?.tone ?? CONDUCTOR_TONE;
const specialists = agents.filter((agent) => !agent.conductor);
const isLensed = conductor != null && activeAgentId !== conductor.id;
const lensedAgent = agents.find((agent) => agent.id === activeAgentId);
```

The `ORBIT` array has four slots for what is now two specialists; `ORBIT[index % ORBIT.length]` already handles that, placing them at the two outer-left positions. Use `ORBIT.slice(1, 3)` instead so the pair sits symmetrically around the conductor, and update the array's doc comment to say the slots are chosen by count, not filled in order.

The label at line 179 reads `Conductor + {specialists.length} active agents` — leave the wording; it is now literally true.

- [ ] **Step 5: Typecheck and test**

Run: `cd desktop && pnpm typecheck && pnpm test`
Expected: PASS, no references to `WORKSPACE_AGENTS` remain.

- [ ] **Step 6: Commit**

```bash
git add desktop/src/features/workspace/
git commit -m "feat(workspace): serve real agents to the bar, Home and Spaces"
```

---

### Task 6: Render the empty and degraded states

The mock array was never empty, so no surface has an empty state. With a real roster all three cases are reachable.

**Files:**
- Modify: `desktop/src/features/workspace/ui/dashboard/HomeDashboard.tsx`
- Modify: `desktop/src/features/workspace/ui/dashboard/SpacesDashboard.tsx`
- Modify: `desktop/src/features/workspace/ui/WorkspaceAgentBar.tsx`

**Interfaces:**
- Consumes: `useWorkspaceAgents` (Task 5).
- Produces: no new exports.

- [ ] **Step 1: Agent bar — degrade to the add button**

In `WorkspaceAgentBar.tsx`, when `agents.length === 0`, render the bar with only the `+` button: skip the conductor slot, the divider and the specialist map. Keep the `data-testid="workspace-agent-bar"` wrapper so existing e2e selectors still resolve.

Dim an offline agent: on `AgentOrbButton`, apply `opacity-40` when `!agent.online`.

- [ ] **Step 2: Home — no roster**

When `agents.length === 0`, render the hero orb with `CONDUCTOR_TONE` and replace the composer with a disabled state carrying the reason:

```tsx
{agents.length === 0 ? (
  <div
    className="mx-auto w-full max-w-2xl rounded-xl border border-border bg-card/60 p-4 text-center"
    data-testid="workspace-agents-empty"
  >
    <b className="block text-2xs font-semibold text-foreground">
      No agents yet
    </b>
    <span className="text-2xs text-muted-foreground">
      Your starter team is set up when you join a relay. Add an agent to begin.
    </span>
  </div>
) : (
  <WorkspaceComposer … />
)}
```

Hide the three prompt tiles in the same branch — they promise agent work that cannot happen.

- [ ] **Step 3: Spaces — no roster**

Apply the same `agents.length === 0` guard: hide the orbit block entirely (including its `workspace-orbit` wrapper) and render the same `workspace-agents-empty` card in place of the composer.

- [ ] **Step 4: Verify by hand**

Run: `cd desktop && pnpm dev`, then in devtools set the relay to a URL with no provisioned team. Confirm Home and Spaces both show the empty card, the agent bar shows only `+`, and nothing throws.

- [ ] **Step 5: Commit**

```bash
git add desktop/src/features/workspace/
git commit -m "feat(workspace): render the empty and offline agent states"
```

---

### Task 7: Make the add button create an agent

**Files:**
- Modify: `desktop/src/features/workspace/ui/WorkspaceSurfaceBars.tsx:28,49`

**Interfaces:**
- Consumes: `AgentDialog` (`@/features/agents/ui/AgentDialog`), `useWorkspaceAgents().reload` (Task 5).
- Produces: no new exports.

- [ ] **Step 1: Replace the navigation with the dialog**

`onAddAgent={() => void goAgents()}` abandons the workspace. Hold open state locally and render Buzz's real dialog over the surface:

```tsx
const [createOpen, setCreateOpen] = React.useState(false);
const { agents, reload } = useWorkspaceAgents();
```

```tsx
<WorkspaceAgentBar
  activeAgentId={shell.activeAgentId}
  agents={agents}
  onAddAgent={() => setCreateOpen(true)}
  onSelectAgent={…}
/>
```

and, as a sibling of the bars container:

```tsx
<AgentDialog
  open={createOpen}
  onOpenChange={setCreateOpen}
  onCreated={() => {
    setCreateOpen(false);
    reload();
  }}
/>
```

Read `AgentDialogCreateProps` before writing this — `AgentDialog.tsx:75` unions it with the two edit variants, and `AgentCreateDialogRouter` at line 109 destructures what create mode actually uses. It is confirmed to require `runtimes: AcpRuntimeCatalogEntry[]` and `onOpenChange`, and to accept `runtimesLoading?`. Pass exactly what the type demands; do not invent prop names. Source `runtimes` from the same `discoverAcpRuntimes` call the agents screen uses rather than adding a second discovery path.

Remove `goAgents` from the `useAppNavigation()` destructuring if nothing else in the file uses it.

- [ ] **Step 2: Typecheck**

Run: `cd desktop && pnpm typecheck`
Expected: PASS.

- [ ] **Step 3: Add the Playwright check**

In `desktop/tests/e2e/deins-workspace.spec.ts`:

```ts
test("the add button creates an agent without leaving the workspace", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("workspace-agent-add").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByTestId("workspace-surface-bars")).toBeVisible();
  await expect(page).toHaveURL("/");
});
```

- [ ] **Step 4: Run it**

Run: `cd desktop && pnpm test:e2e:smoke`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add desktop/src/features/workspace/ui/WorkspaceSurfaceBars.tsx desktop/tests/e2e/deins-workspace.spec.ts
git commit -m "feat(workspace): create agents from the agent bar"
```

---

### Task 8: Replace the bees with orbs

**Files:**
- Modify: `desktop/src/features/onboarding/ui/WelcomeKickoffStage.tsx:14-19`
- Modify: `desktop/src/features/onboarding/ui/CommunityOnboardingFlow.tsx:52-56,187`
- Delete: `desktop/public/onboarding/starter-team/{fizz,honey,bumble}.png`

**Interfaces:**
- Consumes: `GalaxyOrb` (`@/features/workspace/ui/GalaxyOrb`), `agentTone` (Task 1), `WELCOME_TEAM_STARTERS` / `CONDUCTOR_PERSONA_ID` (Task 2).
- Produces: no new exports.

- [ ] **Step 1: Key the kickoff stage on persona, not name**

`STAGE_CHARACTERS` maps a display name to a PNG. Derive it from the starter definitions instead, so a future rename cannot break it:

```tsx
const STAGE_CHARACTERS = WELCOME_TEAM_STARTERS.map((starter) => ({
  name: starter.name,
  personaId: starter.personaId,
  tone: agentTone(starter.personaId, starter.personaId === CONDUCTOR_PERSONA_ID),
}));
```

Replace the `<img src={character.animationUrl}>` with a sized orb. Keep the wrapper element, its `--stagger-index` custom property and the `motion-kickoff-character-enter` class — the entrance choreography is unchanged:

```tsx
<div className="size-16">
  <GalaxyOrb color={character.tone} />
</div>
```

- [ ] **Step 2: Do the same in the onboarding flow**

Delete `STARTER_PERSONA_ANIMATIONS`. At line 187, the `["Fizz", "Honey", "Bumble"].flatMap(…)` preload of PNGs has nothing left to preload — delete it rather than pointing it at orbs; the orb needs no preloading, it renders from the shared WebGL context.

Render each starter's orb from the same derived list as Step 1.

- [ ] **Step 3: Delete the images**

```bash
git rm desktop/public/onboarding/starter-team/fizz.png desktop/public/onboarding/starter-team/honey.png desktop/public/onboarding/starter-team/bumble.png
```

- [ ] **Step 4: Verify no reference survives**

Run: `cd desktop && grep -rn "starter-team" src/ public/`
Expected: no output.

- [ ] **Step 5: Typecheck, test and look at it**

Run: `cd desktop && pnpm typecheck && pnpm test`
Expected: PASS.

Then `pnpm dev` and walk the onboarding kickoff. Confirm three orbs rise into place with the same stagger the bees had, and that the orbs are not clipped by their wrapper — `GalaxyOrb` fills its box completely and must not sit on a coloured background.

- [ ] **Step 6: Commit**

```bash
git add -A desktop/src/features/onboarding desktop/public/onboarding
git commit -m "feat(onboarding): draw the starter team as orbs"
```

---

## Open decision, for the human

`LandingBees.tsx` is **not** in this plan. It renders a fixed scatter of ~30 `FlappingBee` marks — the same component as the app loader. It is not an agent depiction; it is ambient decoration built from the Buzz logo, which the design deliberately keeps.

The spec listed it for conversion. That was inconsistent with the spec's own rule, and the rule is the better half: agent depictions become orbs, brand marks do not. Converting `LandingBees` is a rebrand decision, and it should be made together with `FlappingBee` rather than smuggled in here.

Raise it before starting Task 8 so it can be folded in if the answer is yes.

## Self-review

**Spec coverage.** Mock deletion → Task 4. Tint derivation → Task 1. Conductor and roles → Tasks 2, 5. Names → Task 2. Prompts → Task 2. Reconciliation of existing personas and instances → Task 3. Agent creation → Task 7. Empty and degraded states → Task 6. Bee removal → Task 8. Out of scope in the spec and absent here: `DEFAULT_CORTEX_PATH`, Cortex access, Brain assignment, surface-to-Cortex mapping.

**Deviation from the spec, deliberate.** The spec's `WorkspaceAgent.id` said "ManagedAgent id". `ManagedAgent` has no `id` field — it is keyed by `pubkey`. Task 4 uses the persona ID as `id` and carries `pubkey` alongside, because the shell persists `activeAgentId` and a pubkey is not stable across relays or reinstalls. The spec should be amended to match.

**Type consistency.** `WorkspaceAgent` is defined once, in `workspaceAgents.ts`, and consumed by Tasks 4-7 under that name. `agentTone(personaId, conductor)` keeps its two-argument shape everywhere. `CONDUCTOR_PERSONA_ID` (persona identity) is distinct from the deleted `CONDUCTOR_AGENT_ID` (mock array index) and never used interchangeably.

**Known unknowns, flagged rather than guessed.** Task 5 Step 1 names `useRelayUrl` and tells the implementer to find the real accessor if it differs. Task 7 Step 1 refuses to invent `AgentDialog`'s create-mode props and points at the file to read. Both are places where guessing would produce a plausible, wrong plan.
