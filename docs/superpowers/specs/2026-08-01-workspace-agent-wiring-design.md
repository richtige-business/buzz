# Workspace agent wiring: real agents, orbs instead of bees

Status: approved 2026-08-01
Branch: `feat/deins-workspace-shell`

## Why

The deins workspace shell looks finished and is entirely hollow. Every agent it
shows is invented.

`desktop/src/features/workspace/model/workspaceAgents.ts` is a hardcoded array
of five fictional agents — Personal Conductor, Research, UI Designer, Builder,
Analyst — with hardcoded hex tints. That single file feeds all three surfaces
that appear to know about agents: the global agent bar, the Spaces orbit, and
Home's hero-orb tint. Selecting an agent changes a colour and a label. Nothing
behind it exists.

Meanwhile Buzz ships three real starter agents — Fizz, Honey and Bumble, the
Welcome Team (`builtin-team:welcome`) — provisioned as managed agents against
the relay, with personas, runtimes and an ACP session each. They are absent
from the workspace entirely, and where they do appear elsewhere in the app they
are drawn as cartoon bees.

This change deletes the mock and points the workspace at the real roster.

## Decisions

| Question | Decision |
|---|---|
| Roster source | `listManagedAgents()`, filtered to the Welcome Team and the active relay. |
| Which agents show | The Welcome Team's three. Other managed agents are out of scope for this cycle. |
| The conductor | The team lead, `builtin:fizz`. |
| Names | Conductor, Research, Builder. Display names only — persona IDs stay. |
| System prompts | All three rewritten this cycle, so the names are true on arrival. |
| Orb tint | Derived deterministically from `personaId`, from the reference palette. |
| Bee removal | Agent depictions become orbs. `FlappingBee` — the Buzz logo — stays. |
| Agent creation | The `+` opens Buzz's real `AgentDialog`. No new creation flow. |
| Empty state | A real state, designed. The mock could never be empty; the real roster can. |
| `DEFAULT_CORTEX_PATH` | Left alone. See "Deliberately not in scope". |

## Why persona IDs do not change

`builtin:fizz` is not a local label. `persona_events.rs` serialises an
`AgentDefinition` into a `kind:30175` event whose `d`-tag is the persona slug,
so the persona ID is the NIP-33 coordinate the persona lives at on the relay:
`30175:<owner>:builtin:fizz`.

Changing it is a network-visible identity migration, not a rename. The old
event stays addressable until a NIP-09 `kind:5` tombstone retires it; channel
templates, team packs and any shared persona someone else imported reference
the old coordinate; `migration.rs` identifies legacy built-in avatars by
`persona_id` plus content hash.

The display name is already a separate field — `{ name: "Fizz", personaId:
"builtin:fizz" }`. De-branding needs only the name. The ID becomes an internal
key no user sees.

## Scope

### The mock, deleted

`WORKSPACE_AGENTS` and `CONDUCTOR_AGENT_ID` are removed. `WorkspaceAgent`
survives as the view model, now built from `ManagedAgent` rather than written
by hand.

A new `useWorkspaceAgents()` hook owns the mapping:

```ts
type WorkspaceAgent = {
  id: string;         // persona ID — the selection key
  pubkey: string;     // ManagedAgent identity, for operations
  name: string;       // display name — de-branded
  tone: string;       // derived, not authored
  online: boolean;    // status === "running"
  conductor: boolean; // id === CONDUCTOR_PERSONA_ID
};
```

`ManagedAgent` has no `id` field — it is keyed by `pubkey`. The persona ID is
the selection key instead, because `WorkspaceShellContext` persists
`activeAgentId` and a pubkey is stable across neither relays nor reinstalls.

It resolves the roster through the existing
`pickWelcomeTeamStarterAgentForRelay`, preserving `WELCOME_TEAM_STARTERS`
order so the conductor is always first — the ordering the agent bar and the
orbit both already assume.

### Tint derivation

The reference does not assign these tints by chance. `workspace-pages-v5.html`
names each agent and gives it a tone: `data-name="Research"` carries
`--tone:#5d9eb5`, `data-name="Builder"` carries `--tone:#7aa276`. The
assignment is a design decision, and the agents the reference names take theirs
by definition:

```ts
export const CONDUCTOR_TONE = "#9270b7";
const REFERENCE_TONES = {
  "builtin:honey": "#5d9eb5",
  "builtin:bumble": "#7aa276",
};
const SPECIALIST_TONES = ["#5d9eb5", "#b27692", "#7aa276", "#ba8c58"];
export function agentTone(personaId: string, conductor: boolean): string;
```

An agent the reference never named — one the user creates — derives a stable
tone from its persona ID instead, so nobody has to pick a colour and the same
agent looks the same on every machine.

An earlier draft of this spec derived *every* tint from the persona ID. That
was wrong twice over: it replaced a design decision with chance, and it cannot
deliver what it promises. Hashing arbitrary IDs into four buckets collides at
roughly one in four, and the two IDs that actually ship, `builtin:honey` and
`builtin:bumble`, collide under both the original hash and FNV-1a. Searching
for a hash that happens to separate those two strings would be fitting the
function to the test data, and it would break again on the third specialist.
The hash belongs where a collision is merely unlucky, not where the design
already has an answer.

### The three roles

The starter agents are functionally identical today: same generic onboarding
prompt, differentiated only by name and `role: "lead" | "teammate"`. Renaming
them without changing behaviour would promise three specialists and deliver the
same one three times, so the prompts are rewritten in the same cycle as the
names.

The roles are not invented. Home's own prompt tiles already offer exactly three
affordances — "Research a topic", "Summarize my work", "Build something" — and
have had no agents behind them:

| Persona ID | Name | Role |
|---|---|---|
| `builtin:fizz` | Conductor | Orchestrates. Knows the team, delegates, answers as the workspace's primary voice, and is what "Summarize my work" reaches. |
| `builtin:honey` | Research | Searches, compares and synthesises sources; reports with citations. |
| `builtin:bumble` | Builder | Works in repos and files: writes code, runs commands, produces artefacts. |

The prompts describe the role and the team, and nothing else. They must not
reference Cortex, Brains or the vault — the agents have no Cortex access until
`cortex-runtime-design.md`'s `brainRefs` land, and a prompt that claims a
capability the runtime lacks produces exactly the hollow behaviour this cycle
exists to remove. Cortex-native retrieval replaces the generic wording in
cycle 2; the role sentences survive it unchanged.

`WELCOME_TEAM_STARTERS` gains the display name and prompt so provisioning,
the workspace roster and the ordering all read from one definition.

**The delegation topology already exists.** `ensureWelcomeTeam` configures both
teammates with `respondTo: "allowlist"` containing the lead's pubkey — Honey
and Bumble already respond only to Fizz, and to no one else. The conductor is
not a new mechanism, it is a name and a prompt for a routing rule the Welcome
Team has always had. Nothing in the relay or agent runtime changes here.

### Reconciling agents that already exist

`ensureWelcomeTeam` treats an existing starter as done, apart from a runtime
check: `welcomeStarterRuntimeUpdate` compares the runtime and nothing else. Name
and system prompt are written at creation and never revisited.

Renaming therefore only reaches fresh installs unless reconciliation is added.
Every developer already running deins — and every user past onboarding — would
keep three agents called Fizz, Honey and Bumble with the old generic prompt,
while the workspace claims to show a Conductor.

The starter reconciliation is extended to converge name and system prompt on
the definition, alongside the existing runtime check. It stays idempotent and
overwrites only values that still match the previous built-in defaults, so a
user who renamed an agent or edited its prompt keeps their edit — the same
rule `migration.rs` already applies to built-in avatars, for the same reason.

**Two records carry the name, and they are not equals.** `AgentPersona` holds
`displayName`, `systemPrompt` and `isBuiltIn`; the `ManagedAgent` instance
carries its own name and prompt, copied from the persona at creation.

The persona is authoritative. It is the definition, it is what a `kind:30175`
event publishes to the relay, and it is what any future instance inherits.
Writing only the instance would leave the relay-visible persona still called
Honey, and the next agent created from it would be born with the old identity.

So reconciliation writes the persona first, then converges existing instances
that still hold the superseded values. Both steps carry the same
user-edit guard. Only built-in personas (`isBuiltIn`) are touched; a persona
the user cloned or authored is never rewritten.

### Agent creation

`WorkspaceSurfaceBars` currently routes `onAddAgent` to `goAgents()` — the `+`
navigates to the Agents screen and abandons the workspace. It instead opens
the existing `AgentDialog` over the workspace. On success the roster reloads.

No new creation flow is built. Buzz's dialog already handles personas,
runtimes, credentials and validation.

### Empty and degraded states

The mock array was never empty, so no surface has an empty state. Three real
cases:

| Case | Home | Spaces | Agent bar |
|---|---|---|---|
| Relay not connected | Hero orb untinted, composer disabled with reason | Orbit hidden | `+` only |
| Team not yet provisioned | Prompt to run onboarding | Same | `+` only |
| Team present, all stopped | Normal, orbs dimmed | Normal, orbs dimmed | Orbs dimmed |

Loading is not a fourth state: the roster resolves from local managed-agent
records, so it is present on first paint or genuinely absent.

### Bee removal

| File | Today | After |
|---|---|---|
| `onboarding/ui/WelcomeKickoffStage.tsx` | Three starter PNGs | `GalaxyOrb`, tinted by persona |
| `onboarding/ui/CommunityOnboardingFlow.tsx` | `STARTER_AVATARS` PNG map | Same |
| `onboarding/ui/LandingBees.tsx` | ~30 scattered `FlappingBee` marks | **Unchanged — open decision** |
| `onboarding/welcomeCanvas.ts` | Names Fizz, Honey and Bumble in prose | Conductor, Research, Builder |
| `public/onboarding/starter-team/*.png` | Three bee images | Deleted |
| `shared/ui/buzz-logo/FlappingBee.tsx` | Buzz loader logo | **Unchanged** |

`FlappingBee` is product identity, not an agent depiction. Removing it means
the app stops being Buzz — a decision that belongs to a rebrand, not to this
change.

`LandingBees` is the same call. It renders a fixed scatter of roughly thirty
`FlappingBee` marks: ambient brand decoration built from the logo, not a
depiction of any agent. An earlier draft of this spec listed it for conversion,
which contradicted the rule above. The rule wins — agent depictions become
orbs, brand marks do not. Converting it is a rebrand decision and belongs with
`FlappingBee`, so it is called out for a human rather than folded in silently.

Persona avatar records that still hold a bee PNG are not rewritten here. The
workspace renders orbs from persona identity and ignores `avatarUrl`;
`migration.rs` already owns built-in avatar rewriting and is the right place
for that, in the cycle that changes the personas themselves.

## Deliberately not in scope

**`DEFAULT_CORTEX_PATH`.** `cortexPath.ts` hardcodes
`/Users/lucrobuste/Desktop/Deins/cortex`, so the Brain view points at nothing
on any other machine. Real bug, wrong cycle: `2026-07-31-cortex-runtime-design.md`
moves Cortex documents onto the relay as scoped long-form events, which removes
the need for a configured local path. Fixing it now is work we would discard.

**Cortex access, Brain assignment and Cortex-native prompts.** This cycle
writes role prompts, not Cortex prompts — the distinction matters. Already
specified in `cortex-runtime-design.md`: per-agent `brainRefs`, a private
memory Brain per agent on the existing engram mechanism (`KIND_AGENT_ENGRAM`,
30174), and bounded per-turn retrieval instead of a whole-vault dump. The role
sentences written here survive that change; the retrieval wording arrives with
it. This cycle only ensures the agents it will attach to are real.

**Surface-to-Cortex mapping** (Plugins → `connections/`, Tasks → `crons/`,
Library → `brains/`). Those destinations point at real Buzz features today —
`Tasks` is Buzz Workflows, kind 30620. Re-pointing them is a data-source
replacement, not wiring, and it depends on the relay-backed Cortex above.

## Testing

Node's test runner, failing test first, per the repo's global constraints.

| Unit | Proves |
|---|---|
| `agentTone.test.mjs` | Conductor is always index 0; derivation is stable across runs; distinct personas get distinct tones for the Welcome Team's three. |
| `workspaceAgents.test.mjs` | Managed agents map to view models in starter order; the lead is marked conductor; a missing team member yields the empty state rather than a partial roster. |
| `workspaceAgentRoster.test.mjs` | Relay-scoped filtering excludes agents from another relay; stopped agents are present but offline. |
| `welcomeStarterReconcile.test.mjs` | An agent still holding a previous built-in name and prompt converges on the new definition; a user-edited name or prompt is left untouched; reconciling twice changes nothing the second time. |

Playwright covers the two behaviours a unit test cannot: `+` opens the dialog
over the workspace rather than navigating away, and selecting an agent lenses
the Spaces orbit.

The existing e2e suites keep their ids. `WorkspaceOrbSlot`'s `workspace-hero-orb`
and the orbit's `workspace-orbit` test ids are unchanged, so the shell suites
that already assert on them continue to apply.

## Risks

**The Welcome Team may not exist.** `ensureWelcomeTeam` provisions it during
onboarding; a workspace opened against a fresh relay has no agents at all. The
empty state above is the mitigation, and it is the reason empty states are in
this cycle rather than deferred.

**Persona avatars outlive this change.** Users who already ran onboarding have
bee PNGs stored in `managed-agents.json`. The workspace ignores them by
rendering orbs from identity, so they are invisible — but they are still there,
and Buzz surfaces outside the workspace will still show them until the persona
migration runs.

**Renaming a built-in persona republishes it.** Writing `displayName` and
`systemPrompt` on a built-in persona emits a fresh `kind:30175` event at the
same coordinate. That is the intended behaviour of a replaceable event and
needs no tombstone — but it is a relay-visible write, so it must happen once
per relay and be idempotent, not on every app start. The reconciliation guard
is what makes that true, which is why it is specified rather than left to the
implementation.
