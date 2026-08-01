# Spaces Council Channel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn Councils into real private Spaces channels that run a durable three-stage managed-agent deliberation and open in the spatial Canvas by default, with a complete Chat alternative over the same event timeline.

**Architecture:** A Council is a private Buzz `stream` channel classified by `conversation_kind=council`. The desktop creates the channel, attaches at least three managed agents, and publishes one owner-signed Council configuration. A relay-hosted `buzz-council` coordinator advances durable, channel-scoped signed events through independent opinions, anonymized peer review, and Eldest synthesis. Managed `buzz-acp` runtimes execute isolated Council requests and publish signed contributions; neither the desktop nor the relay calls a model directly. Canvas and Chat are projections of the same persisted events.

**Tech Stack:** Rust (`buzz-core`, `buzz-db`, `buzz-sdk`, new `buzz-council`, `buzz-relay`, `buzz-acp`, Tauri), PostgreSQL/SQLx migrations, Nostr/NIP-29 events, React 19, TypeScript, TanStack Query/Router, Tailwind, Node test runner, Playwright.

## Global Constraints

- Design authority: `docs/superpowers/specs/2026-08-01-spaces-council-channel-design.md` (commit `bff2a6bb`).
- Prerequisite: land `docs/superpowers/plans/2026-08-01-functional-agent-conversations.md` before starting Task 1. Council must reuse its `ChannelConversationKind`, real channel-backed timeline/send primitives, and Workspace routing instead of duplicating them.
- A Council is always a private `stream`; `council` is a conversation classification, not a new SQL `channel_type` enum value.
- Only managed agents occupy seats. The human creator remains channel owner/moderator and is never rendered or counted as a seat.
- A valid configuration has at least three unique agent pubkeys, exactly one Eldest, and no unmanaged users.
- Version 1 has one deliberation mode only: independent opinions -> anonymized peer review -> final synthesis by the Eldest.
- Opening or re-entering a Council selects Canvas. Chat remains one click away; navigating away and back resets that Council to Canvas again.
- Reviews are collapsed by default in Chat. Opinions and the final synthesis remain expanded.
- Every Council protocol event is signed, persisted, scoped by the channel `h` tag, and tenant-isolated. The event log is authoritative; SQL run tables are resumable projections and leases.
- Opinion and review requests run in bounded parallel. An individual agent gets one retry. At least two successful opinions are required. Missing reviews produce a partial run, but synthesis continues. Eldest synthesis gets one retry and has no fallback synthesizer.
- Cancellation and terminal failures are durable statuses. Relay restart resumes non-terminal runs from expired leases without duplicating requests or contributions.
- Do not expose identity mapping inside review prompts. Council agent turns are isolated and receive only their coordinator request, not the normal channel transcript.
- Do not add `@react-three/fiber` or a second orb implementation. Render the spatial stage with accessible DOM positioning and the canonical `GalaxyOrb`; use the existing `three` dependency only if a visual primitive cannot be expressed with existing components.
- Preserve unrelated working-tree changes. At plan-writing time these files were already modified: `CommunityRail.tsx`, `workspaceNavigation.ts`, `WorkspaceConversationSurface.tsx`, `WorkspaceGlobalActions.tsx`, `AgentTerminalChat.tsx`, and `resources/PluginsScreen.tsx`. Re-run `git status --short`, inspect overlapping diffs, and stage only Council hunks.
- Activate Hermit before Rust commands and Git hooks: `. ./bin/activate-hermit`.
- Every commit must use `git commit -s` for DCO sign-off.
- Do not introduce `unsafe`, production `unwrap()`, or production `expect()`.

## Protocol Contract

Reserve these kinds together and keep Rust and TypeScript constants in lockstep:

| Kind | Name | Signer | Purpose |
|---:|---|---|---|
| 30178 | `KIND_COUNCIL_CONFIG` | Council owner | Replaceable seat roster and mode configuration |
| 44300 | `KIND_COUNCIL_RUN_REQUEST` | Council owner | Starts a run with the user's prompt |
| 44301 | `KIND_COUNCIL_AGENT_REQUEST` | Relay | Assigns one isolated stage request to one agent |
| 44302 | `KIND_COUNCIL_CONTRIBUTION` | Assigned agent | Returns an opinion, review, or synthesis |
| 44303 | `KIND_COUNCIL_RUN_STATUS` | Relay | Durable stage, progress, partial, completion, or error state |
| 44304 | `KIND_COUNCIL_RUN_CANCEL` | Council owner | Requests durable cancellation |

Required tags:

```text
config:        ["d", <channel-uuid>] ["h", <channel-uuid>]
run request:   ["h", <channel-uuid>] ["run", <run-uuid>] ["a", "30178:<owner-pubkey>:<channel-uuid>"]
agent request: ["h", <channel-uuid>] ["run", <run-uuid>] ["stage", <stage>] ["seat", <seat-id>] ["p", <agent-pubkey>] ["e", <run-request-event-id>]
contribution:  ["h", <channel-uuid>] ["run", <run-uuid>] ["stage", <stage>] ["seat", <seat-id>] ["e", <agent-request-event-id>]
status/cancel: ["h", <channel-uuid>] ["run", <run-uuid>] ["e", <run-request-event-id>]
```

Canonical JSON uses `version: 1`, snake_case enum values, UUID strings for `run_id`/`seat_id`, and plain Markdown bodies. `first_opinion`, `peer_review`, and `final_synthesis` are the only stage values. Status values are `queued`, `running`, `partial`, `completed`, `cancelled`, and `failed`. Stable error codes are `insufficient_opinions`, `agent_unavailable`, `request_timeout`, `invalid_contribution`, `eldest_failed`, and `cancelled_by_owner`.

## File and Responsibility Map

### Shared domain and storage

- Modify `crates/buzz-core/src/channel.rs` — add `Council` to the prerequisite conversation classification.
- Create `crates/buzz-core/src/council.rs` — protocol payloads, stages, statuses, seat validation, stable error codes.
- Modify `crates/buzz-core/src/kind.rs` and `crates/buzz-core/src/lib.rs` — Council kind constants and exports.
- Modify `crates/buzz-sdk/src/builders.rs` — typed builders for config, run, request, contribution, status, and cancel events.
- Create `migrations/0028_channel_conversation_kind_council.sql` — allow the `council` classification.
- Create `migrations/0029_council_runs.sql` — create run/step projections without rewriting an already-applied migration.
- Create `crates/buzz-db/src/council.rs` and modify `crates/buzz-db/src/lib.rs` — idempotent run projection, step state, contribution acceptance, leasing, and recovery queries.
- Modify `crates/buzz-db/src/migration.rs` — migration manifest assertions.

### Coordinator and agent runtime

- Create `crates/buzz-council/Cargo.toml`, `src/lib.rs`, `src/model.rs`, `src/action_sink.rs`, and `src/engine.rs` — pure state machine plus async side-effect boundary.
- Modify root `Cargo.toml` — workspace member/dependency.
- Create `crates/buzz-relay/src/council_sink.rs` — relay-signed Council request/status publication through normal storage/fan-out.
- Modify `crates/buzz-relay/src/handlers/ingest.rs` and `side_effects.rs` — signer/role/schema validation and coordinator notifications.
- Modify `crates/buzz-relay/src/state.rs`, `main.rs`, `lib.rs`, and `Cargo.toml` — coordinator lifecycle, lease recovery, and shutdown.
- Create `crates/buzz-acp/src/council.rs` — targeted request parsing, isolated prompt construction, response collection, signed contribution publication.
- Modify `crates/buzz-acp/src/relay.rs`, `filter.rs`, `pool.rs`, and `lib.rs` — Council subscription, trusted targeted dispatch, isolated session source, and captured assistant text.

### Desktop projection and UI

- Modify `desktop/src/shared/constants/kinds.ts` and `desktop/src/shared/api/types.ts` — Council constants and typed payloads.
- Create `desktop/src/features/councils/model/councilEvents.ts` — strict event parser.
- Create `desktop/src/features/councils/model/councilTimeline.ts` — deterministic run/stage/seat projection.
- Create `desktop/src/features/councils/model/councilLayout.ts` — deterministic accessible seat geometry.
- Create `desktop/src/features/councils/hooks.ts` — config/history/live subscriptions and mutations.
- Create `desktop/src/features/councils/model/useCouncilCreateController.ts` — resumable private-channel + agent attachment + config orchestration.
- Create `desktop/src/features/councils/ui/CouncilSetupDialog.tsx`, `CouncilScreen.tsx`, `CouncilCanvas.tsx`, `CouncilChat.tsx`, `CouncilPromptBar.tsx`, `CouncilSeat.tsx`, `CouncilTimelineDrawer.tsx`, and `CouncilRunStatus.tsx`.
- Modify `desktop/src/features/workspace/ui/WorkspaceSidebarNav.tsx`, `WorkspaceConversationSurface.tsx`, and `desktop/src/app/routes/ChannelRouteScreen.tsx` — real Council list, Council route branch, and Canvas-on-entry behavior.
- Modify `desktop/src/features/workspace/model/workspaceResourceData.ts` — remove Council fixtures once unused.
- Modify `desktop/src/testing/e2eBridge.ts` and `desktop/tests/e2e/deins-workspace.spec.ts` — deterministic Council acceptance.

---

### Prerequisite Gate: land real agent conversations first

**Files:**
- Read: `docs/superpowers/plans/2026-08-01-functional-agent-conversations.md`
- Verify: `crates/buzz-core/src/channel.rs`
- Verify: `desktop/src/shared/api/types.ts`
- Verify: `desktop/src/features/workspace/model/usePersonalChatController.ts`

**Interfaces:**
- Consumes: `ChannelConversationKind::PersonalAgent`, `Channel.conversationKind`, real channel chat/history/subscription primitives.
- Produces: no code; this is a sequencing gate.

- [ ] **Step 1: Confirm the prerequisite is implemented, not merely planned**

Run:

```bash
rg -n 'ChannelConversationKind|conversationKind|usePersonalChatController' \
  crates/buzz-core/src/channel.rs \
  desktop/src/shared/api/types.ts \
  desktop/src/features/workspace/model
```

Expected: concrete enum/type/controller implementations are found. If they are absent, stop this plan and execute `2026-08-01-functional-agent-conversations.md` first.

- [ ] **Step 2: Establish a clean Council baseline**

Run:

```bash
. ./bin/activate-hermit
cargo test -p buzz-core channel
cd desktop && pnpm typecheck
```

Expected: PASS. Record any pre-existing failures before Council work; do not absorb unrelated failures into this plan.

---

### Task 1: Add the Council channel classification and migration

**Files:**
- Create: `migrations/0028_channel_conversation_kind_council.sql`
- Modify: `crates/buzz-core/src/channel.rs`
- Modify: `crates/buzz-db/src/migration.rs`
- Modify: `desktop/src/shared/api/types.ts`
- Test: inline Rust tests plus the Desktop TypeScript compiler

**Interfaces:**
- Consumes: prerequisite `ChannelConversationKind::PersonalAgent` and nullable `channels.conversation_kind`.
- Produces: `ChannelConversationKind::Council`, serialized as `council`, and `Channel.conversationKind: 'personal_agent' | 'council' | null`.

- [ ] **Step 1: Write failing round-trip and migration assertions**

Extend the core enum test to require both values and reject `team`. Extend `embedded_migrator_contains_consolidated_initial_schema` to expect migration version 28 and SQL containing `channels_conversation_kind_check` plus the literal `council`.

- [ ] **Step 2: Run focused tests and verify failure**

```bash
. ./bin/activate-hermit
cargo test -p buzz-core channel::tests::conversation_kind_round_trips
cargo test -p buzz-db migration::tests::embedded_migrator_contains_consolidated_initial_schema
```

Expected: FAIL because `Council` and migration 0028 do not exist.

- [ ] **Step 3: Extend the enum and constraint without changing channel type**

Add `Council => "council"` to `ChannelConversationKind`. In migration 0028, replace the prerequisite constraint safely:

```sql
ALTER TABLE channels DROP CONSTRAINT IF EXISTS channels_conversation_kind_check;
ALTER TABLE channels ADD CONSTRAINT channels_conversation_kind_check
  CHECK (conversation_kind IS NULL OR conversation_kind IN ('personal_agent', 'council'));
```

Do not alter `channel_type`.

- [ ] **Step 4: Thread the new literal through Rust/Tauri/TypeScript projections**

Update exhaustive matches only. Do not add a parallel `is_council` boolean.

- [ ] **Step 5: Run tests and commit**

```bash
. ./bin/activate-hermit
cargo test -p buzz-core channel
cargo test -p buzz-db migration
cd desktop && pnpm typecheck
git add migrations/0028_channel_conversation_kind_council.sql crates/buzz-core/src/channel.rs crates/buzz-db/src/migration.rs desktop/src/shared/api/types.ts
git commit -s -m "feat(council): classify Council channels"
```

Expected: all commands PASS; commit contains no channel-type enum change.

---

### Task 2: Define the signed Council protocol in core and SDK

**Files:**
- Create: `crates/buzz-core/src/council.rs`
- Modify: `crates/buzz-core/src/kind.rs`
- Modify: `crates/buzz-core/src/lib.rs`
- Modify: `crates/buzz-sdk/src/builders.rs`
- Test: inline `#[cfg(test)]` modules

**Interfaces:**
- Produces: `CouncilConfigV1`, `CouncilSeat`, `CouncilStage`, `CouncilRunStatus`, `CouncilErrorCode`, request/contribution payloads.
- Produces: constants 30178 and 44300-44304 plus typed event builders.
- Consumes: existing `h`-scoped builder conventions and Nostr event signing.

- [ ] **Step 1: Write failing validation tests**

Pin these cases: three unique agents + one Eldest passes; two seats fails; duplicate agent fails; zero/two Eldests fail; unknown version/mode/stage/status/error code fails; body length and blank prompt fail.

```rust
let config = CouncilConfigV1::new("Strategy", seats_with_one_eldest());
assert!(config.validate().is_ok());
assert_eq!(config.mode, CouncilMode::IndependentPeerReviewSynthesis);
```

- [ ] **Step 2: Write failing builder tag tests**

Assert exact tag cardinality for all six kinds, especially one `h`, one `run`, one `stage` where applicable, one assigned `p`, and one referenced request `e`.

- [ ] **Step 3: Run tests and verify failure**

```bash
. ./bin/activate-hermit
cargo test -p buzz-core council
cargo test -p buzz-sdk council
```

Expected: FAIL because the module and builders do not exist.

- [ ] **Step 4: Implement strict payloads and constants**

Use `#[serde(deny_unknown_fields)]` for inbound protocol payloads. Keep Markdown body limits explicit (`prompt <= 32 KiB`, contribution `<= 128 KiB`) and validate UUIDs before DB work. Add all constants to `ALL_KINDS`; assert 30178 is parameterized replaceable and 44300-44304 are regular stored kinds.

- [ ] **Step 5: Implement typed builders**

Builders accept validated domain types, not arbitrary JSON. The status and agent-request builders remain usable behind the relay action sink; public clients can construct run/cancel/config/contribution only.

- [ ] **Step 6: Run tests and commit**

```bash
. ./bin/activate-hermit
cargo test -p buzz-core council
cargo test -p buzz-core kind
cargo test -p buzz-sdk council
git add crates/buzz-core/src/council.rs crates/buzz-core/src/kind.rs crates/buzz-core/src/lib.rs crates/buzz-sdk/src/builders.rs
git commit -s -m "feat(council): define durable event protocol"
```

---

### Task 3: Add idempotent run, step, and lease projections

**Files:**
- Create: `migrations/0029_council_runs.sql`
- Create: `crates/buzz-db/src/council.rs`
- Modify: `crates/buzz-db/src/lib.rs`
- Test: inline SQLx tests in `crates/buzz-db/src/council.rs`

**Interfaces:**
- Produces: `CouncilRunRecord`, `CouncilStepRecord`, `claim_runnable_runs`, `record_request_once`, `accept_contribution_once`, `mark_run_status`.
- Consumes: immutable signed event IDs and `(community_id, channel_id, run_id)` tenant scope.

- [ ] **Step 1: Write failing database tests**

Cover: cross-community same UUID isolation; duplicate run event is idempotent; only one live request per `(run, stage, seat, attempt)`; only the expected agent/request event can complete a step; concurrent lease claims return one winner; expired lease is reclaimable; terminal/cancelled runs are never reclaimed.

- [ ] **Step 2: Run focused tests and verify failure**

```bash
. ./bin/activate-hermit
cargo test -p buzz-db council -- --nocapture
```

Expected: FAIL because tables and DB module do not exist.

- [ ] **Step 3: Add projection tables**

Create migration 0029. Add `council_runs` with composite tenant/channel/run uniqueness, owner/config/request event IDs, prompt, stage/status, partial flag, lease holder/expiry, terminal error, timestamps. Add `council_steps` keyed by run/stage/seat/attempt with assigned agent, request/contribution IDs, status, and error. Foreign keys must include `community_id`; indexes must support non-terminal expired lease scans and run timeline lookup. Update the migration manifest test to expect 29 migrations. Never edit migration 0028 after Task 1 commits it.

- [ ] **Step 4: Implement transactional invariants**

Use `INSERT ... ON CONFLICT DO NOTHING` for event idempotency and `FOR UPDATE SKIP LOCKED` for bounded claim batches. Validate expected signer/request before accepting a contribution. A cancellation update must win over a concurrent stage advance.

- [ ] **Step 5: Run tests and commit**

```bash
. ./bin/activate-hermit
cargo test -p buzz-db council -- --nocapture
cargo test -p buzz-db migration
git add migrations/0029_council_runs.sql crates/buzz-db/src/council.rs crates/buzz-db/src/lib.rs crates/buzz-db/src/migration.rs
git commit -s -m "feat(council): persist resumable run projections"
```

---

### Task 4: Implement the pure Council coordinator state machine

**Files:**
- Create: `crates/buzz-council/Cargo.toml`
- Create: `crates/buzz-council/src/lib.rs`
- Create: `crates/buzz-council/src/model.rs`
- Create: `crates/buzz-council/src/action_sink.rs`
- Create: `crates/buzz-council/src/engine.rs`
- Modify: root `Cargo.toml`

**Interfaces:**
- Consumes: `CouncilRunRecord`, step records, validated config, injected clock, and `CouncilActionSink`.
- Produces: idempotent `AgentRequestAction` and `RunStatusAction`; never invokes a model.

- [ ] **Step 1: Write failing transition-table tests with a fake sink**

Pin the complete graph:

```text
queued -> first_opinion -> peer_review -> final_synthesis -> completed
                                |                 |
                                v                 v
                             partial            failed
any non-terminal state -> cancelled
```

Test opinions dispatch in parallel; every failed seat receives exactly attempts 1 and 2; two opinions advance; fewer than two fail with `insufficient_opinions`; reviews retry once then mark partial; only the configured Eldest receives synthesis; synthesis failure after retry is `eldest_failed`; replaying the same inputs emits no duplicate action keys.

- [ ] **Step 2: Run the crate tests and verify failure**

```bash
. ./bin/activate-hermit
cargo test -p buzz-council
```

Expected: FAIL because the crate does not exist.

- [ ] **Step 3: Define the side-effect boundary**

```rust
pub trait CouncilActionSink: Send + Sync {
    fn request_agent(&self, action: AgentRequestAction)
        -> impl Future<Output = Result<String, CouncilEngineError>> + Send;
    fn publish_status(&self, action: RunStatusAction)
        -> impl Future<Output = Result<String, CouncilEngineError>> + Send;
}
```

Every action carries a deterministic idempotency key derived from run/stage/seat/attempt or run/status revision.

- [ ] **Step 4: Implement bounded parallel dispatch and deterministic review bundles**

Opinions and reviews may dispatch concurrently, capped by config (default 8). Each reviewer receives other successful opinions labeled `Opinion A`, `Opinion B`, etc., sorted by seat UUID; omit pubkeys, names, and author event IDs from content. Synthesis receives successful opinions plus successful reviews, with missing-review markers but no fallback model.

- [ ] **Step 5: Run tests and commit**

```bash
. ./bin/activate-hermit
cargo test -p buzz-council
cargo clippy -p buzz-council --all-targets -- -D warnings
git add Cargo.toml crates/buzz-council
git commit -s -m "feat(council): add durable coordinator engine"
```

---

### Task 5: Enforce Council authorization and feed accepted events into the coordinator

**Files:**
- Modify: `crates/buzz-relay/src/handlers/ingest.rs`
- Modify: `crates/buzz-relay/src/handlers/side_effects.rs`
- Modify: `crates/buzz-relay/src/lib.rs`
- Modify: `crates/buzz-relay/Cargo.toml`
- Test: inline relay handler tests

**Interfaces:**
- Consumes: Council protocol payloads, channel membership/role APIs, `user::is_agent_owned_by`.
- Produces: accepted owner config/run/cancel and assigned-agent contribution events; rejects forged coordinator events.

- [ ] **Step 1: Write failing authorization matrix tests**

Test that:

- config/run/cancel require a private `stream` with `conversation_kind=council` and a channel owner signer;
- every configured seat is a current bot member whose `agent_owner_pubkey` is the Council owner;
- agent requests/statuses are relay-signed only;
- contributions require the exact assigned agent, matching `h/run/stage/seat/e`, and an outstanding step;
- normal channel members cannot forge a request/status/contribution;
- every query includes the connection-resolved community.

- [ ] **Step 2: Run focused tests and verify failure**

```bash
. ./bin/activate-hermit
cargo test -p buzz-relay council_authorization
```

Expected: FAIL because Council cases are unhandled.

- [ ] **Step 3: Add fail-closed ingest validation**

Parse and validate before storage. Reuse the existing membership lock/role lookup rather than caching mutable Council authority. For config replacement, revalidate the entire seat set atomically. Reject `KIND_COUNCIL_AGENT_REQUEST` and `KIND_COUNCIL_RUN_STATUS` unless `event.pubkey == state.relay_keypair.public_key()`.

- [ ] **Step 4: Add idempotent side effects after durable storage**

Project config/run/contribution/cancel into `buzz-db` only after the event row commits. Notify the engine by run key; duplicate fan-out or replay must produce the same projection and no new attempt.

- [ ] **Step 5: Run tests and commit**

```bash
. ./bin/activate-hermit
cargo test -p buzz-relay council_authorization
cargo test -p buzz-relay handlers::ingest
git add crates/buzz-relay/src/handlers/ingest.rs crates/buzz-relay/src/handlers/side_effects.rs crates/buzz-relay/src/lib.rs crates/buzz-relay/Cargo.toml
git commit -s -m "feat(council): authorize Council protocol events"
```

---

### Task 6: Wire relay signing, recovery, and graceful shutdown

**Files:**
- Create: `crates/buzz-relay/src/council_sink.rs`
- Modify: `crates/buzz-relay/src/state.rs`
- Modify: `crates/buzz-relay/src/main.rs`
- Test: inline unit tests and ignored PostgreSQL integration test in `council_sink.rs`

**Interfaces:**
- Consumes: `CouncilActionSink`, relay keypair, `buzz-db`, normal event persistence and pub/sub.
- Produces: relay-signed 44301/44303 events and a restart-safe coordinator worker.

- [ ] **Step 1: Write failing sink tests**

Assert generated events have the exact kind/tags/payload, use the stable relay identity, persist before fan-out, and return the stored event ID. Assert deterministic action keys prevent duplicate publication after a simulated crash between storage and projection update.

- [ ] **Step 2: Write failing recovery test**

Seed a run with an expired lease and one completed opinion, create two engine instances, and assert only one claims it and only the missing opinion requests are emitted.

- [ ] **Step 3: Run tests and verify failure**

```bash
. ./bin/activate-hermit
cargo test -p buzz-relay council_sink
```

Expected: FAIL because the sink and `AppState.council_engine` do not exist.

- [ ] **Step 4: Implement the sink and engine lifecycle**

Mirror the safe weak-reference pattern in `workflow_sink.rs` to avoid `AppState -> engine -> sink -> AppState` cycles. Start one periodic expired-lease scan from `main.rs`, wake immediately on accepted Council events, and stop via a `CancellationToken`. Use a short claim lease renewed while actions are in flight; do not hold DB transactions across network/publish awaits.

- [ ] **Step 5: Run tests and commit**

```bash
. ./bin/activate-hermit
cargo test -p buzz-relay council_sink
cargo test -p buzz-council
git add crates/buzz-relay/src/council_sink.rs crates/buzz-relay/src/state.rs crates/buzz-relay/src/main.rs
git commit -s -m "feat(council): run coordinator in the relay"
```

---

### Task 7: Execute isolated Council turns in managed agent runtimes

**Files:**
- Create: `crates/buzz-acp/src/council.rs`
- Modify: `crates/buzz-acp/src/relay.rs`
- Modify: `crates/buzz-acp/src/filter.rs`
- Modify: `crates/buzz-acp/src/pool.rs`
- Modify: `crates/buzz-acp/src/lib.rs`
- Test: inline tests in the files above

**Interfaces:**
- Consumes: relay-signed, `p`-targeted 44301 events in a subscribed Council channel.
- Produces: one agent-signed 44302 contribution containing captured final assistant Markdown.
- Produces: `PromptSource::Council` and an isolated Council session key.

- [ ] **Step 1: Write failing target and trust tests**

Pin rejection of wrong `p`, missing/duplicate scope tags, malformed payload, ordinary-author request, non-member channel, and duplicate request event ID. Pin acceptance only for a relay-admitted targeted request.

- [ ] **Step 2: Write failing isolation and collection tests**

Assert a Council prompt contains the question and coordinator-supplied stage bundle but no normal channel history, author mapping, base-chat reply instruction, or other run. Feed `agent_message_chunk` updates and assert chunks combine in order into one Markdown body. A successful empty answer is `invalid_contribution` and must not publish.

- [ ] **Step 3: Run tests and verify failure**

```bash
. ./bin/activate-hermit
cargo test -p buzz-acp council
```

Expected: FAIL because Council dispatch and response capture do not exist.

- [ ] **Step 4: Add the subscription and isolated prompt source**

Include 44301 in every discovered channel subscription independently of user-configured message rules. Route it before the ordinary author/rule gate. Key Council sessions by `(channel_id, run_id, stage, seat_id, attempt)` so first opinions never inherit another seat's transcript and review/synthesis only receive explicit bundles.

- [ ] **Step 5: Capture assistant output without requiring an agent tool call**

Extend `PromptResult` with `assistant_text: Option<String>` populated by a bounded `AssistantTextAccumulator` for `agent_message_chunk` updates. Ordinary channel turns ignore the field. Council completion validates the non-empty result, builds 44302 with the original request `e` tag, signs with the managed agent keys, and publishes through `RelayEventPublisher`.

- [ ] **Step 6: Map runtime failure to coordinator retry**

On timeout, agent exit, authentication error, cancellation, or invalid output, publish no forged contribution. Let the outstanding step expire so the coordinator performs its one allowed retry; include structured local logs with run/stage/seat/attempt but never prompt content.

- [ ] **Step 7: Run tests and commit**

```bash
. ./bin/activate-hermit
cargo test -p buzz-acp council
cargo test -p buzz-acp pool
cargo clippy -p buzz-acp --all-targets -- -D warnings
git add crates/buzz-acp/src/council.rs crates/buzz-acp/src/relay.rs crates/buzz-acp/src/filter.rs crates/buzz-acp/src/pool.rs crates/buzz-acp/src/lib.rs
git commit -s -m "feat(council): execute isolated managed-agent seats"
```

---

### Task 8: Add strict Desktop event parsing and a shared timeline projection

**Files:**
- Modify: `desktop/src/shared/constants/kinds.ts`
- Modify: `desktop/src/shared/api/types.ts`
- Create: `desktop/src/features/councils/model/councilEvents.ts`
- Create: `desktop/src/features/councils/model/councilEvents.test.mjs`
- Create: `desktop/src/features/councils/model/councilTimeline.ts`
- Create: `desktop/src/features/councils/model/councilTimeline.test.mjs`
- Create: `desktop/src/features/councils/hooks.ts`

**Interfaces:**
- Consumes: persisted/live Relay events 30178 and 44300-44304.
- Produces: `CouncilConfig`, `CouncilRunView`, `CouncilSeatView`, `CouncilTimelineItem[]`, and query/mutation hooks shared by Canvas and Chat.

- [ ] **Step 1: Write failing parser tests**

Test exact tags, versions, enums, size limits, UUIDs, signer relationships, unknown fields, and malformed JSON. The parser returns a typed error item for visible diagnostics; it never throws from render code.

- [ ] **Step 2: Write failing reducer tests**

Shuffle event order and duplicate events, then assert a deterministic projection. Cover queued/running/partial/completed/cancelled/failed, retry attempts, late contributions after cancel, incomplete runs, and multiple historical runs. Assert reviews default to `collapsed: true`.

- [ ] **Step 3: Run tests and verify failure**

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/councils/model/councilEvents.test.mjs src/features/councils/model/councilTimeline.test.mjs
```

Expected: FAIL because modules do not exist.

- [ ] **Step 4: Implement constants, parser, and pure reducer**

Add the Council kinds to channel history/live filters but exclude agent requests and raw status churn from unread counts. Sort runs by request timestamp/event ID; within a run sort stage then stable seat order. Keep raw review identities out of display labels and render `Reviewer 1`, `Reviewer 2`, etc.

- [ ] **Step 5: Implement hooks over existing relay primitives**

Reuse `useChannelMessagesQuery`, `useChannelSubscription`, and the standard signed event submission path. Expose `useCouncilConfig`, `useCouncilRuns`, `useStartCouncilRun`, `useCancelCouncilRun`; do not open a second WebSocket.

- [ ] **Step 6: Run tests and commit**

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/councils/model/councilEvents.test.mjs src/features/councils/model/councilTimeline.test.mjs
pnpm typecheck
git add desktop/src/shared/constants/kinds.ts desktop/src/shared/api/types.ts desktop/src/features/councils/model desktop/src/features/councils/hooks.ts
git commit -s -m "feat(council): project Council event timelines"
```

---

### Task 9: Create Councils from Spaces with managed-agent seats

**Files:**
- Create: `desktop/src/features/councils/model/useCouncilCreateController.ts`
- Create: `desktop/src/features/councils/model/councilSetupMachine.ts`
- Create: `desktop/src/features/councils/model/councilSetupMachine.test.mjs`
- Create: `desktop/src/features/councils/ui/CouncilSetupDialog.tsx`
- Modify: `desktop/src/features/workspace/ui/WorkspaceSidebarNav.tsx`
- Modify: `desktop/src/features/workspace/model/workspaceResourceData.ts`

**Interfaces:**
- Consumes: existing channel-create mutation, `attachManagedAgentToChannel`, managed-agent roster, owner identity, Council config builder.
- Produces: one private stream channel classified `council`, at least three agent bot memberships, owner-signed config, navigation to the channel.

- [ ] **Step 1: Write failing setup-machine tests**

Pin resumable steps `create_channel -> attach_agents -> publish_config -> navigate`. Retry after partial attachment must reuse the same channel and skip already attached agents. Reject fewer than three agents, duplicate agents, missing Eldest, stopped/unavailable agents, and selecting the human identity.

- [ ] **Step 2: Run the focused test and verify failure**

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/councils/model/councilSetupMachine.test.mjs
```

Expected: FAIL because the machine does not exist.

- [ ] **Step 3: Implement the controller with existing mutations**

Create with `{ channelType: 'stream', visibility: 'private', conversationKind: 'council' }`; then attach each selected managed agent with the existing attachment primitive; finally publish 30178. On failure, preserve the created channel ID and completed attachments for retry. Never delete the channel automatically as rollback.

- [ ] **Step 4: Build the setup dialog**

Fields: Council name, searchable managed-agent multi-select, one Eldest radio selection. Show exactly why an agent is unavailable. The primary action stays disabled until the invariant is valid; pending UI shows the current setup step.

- [ ] **Step 5: Replace fixtures in the sidebar**

Filter the real channel query by `conversationKind === 'council'`; sort by latest Council event; route each item to its channel; wire the plus button to the setup dialog; remove `COUNCIL_ENTRIES` only after zero references remain.

- [ ] **Step 6: Run tests and commit**

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/councils/model/councilSetupMachine.test.mjs
pnpm typecheck
! rg -n 'COUNCIL_ENTRIES' src
git add desktop/src/features/councils/model/useCouncilCreateController.ts desktop/src/features/councils/model/councilSetupMachine.ts desktop/src/features/councils/model/councilSetupMachine.test.mjs desktop/src/features/councils/ui/CouncilSetupDialog.tsx desktop/src/features/workspace/ui/WorkspaceSidebarNav.tsx desktop/src/features/workspace/model/workspaceResourceData.ts
git commit -s -m "feat(council): create Councils from managed agents"
```

Expected: tests/typecheck PASS and fixture scan prints no match.

---

### Task 10: Route Council channels to Canvas by default

**Files:**
- Create: `desktop/src/features/councils/ui/CouncilScreen.tsx`
- Modify: `desktop/src/app/routes/ChannelRouteScreen.tsx`
- Modify: `desktop/src/features/workspace/ui/WorkspaceConversationSurface.tsx`
- Create: `desktop/src/features/councils/model/councilViewMode.ts`
- Create: `desktop/src/features/councils/model/councilViewMode.test.mjs`

**Interfaces:**
- Consumes: active `Channel.conversationKind`, Workspace Chat/Canvas toggle, standard route params.
- Produces: Council-specific Chat/Canvas children while retaining the shared surface bars and connected-app panel.

- [ ] **Step 1: Write failing mode-transition tests**

Pin: normal channels preserve current mode; entering Council A selects Canvas; toggling A to Chat persists while A remains active; entering normal channel then re-entering A selects Canvas again; switching directly A -> B selects Canvas for B.

- [ ] **Step 2: Run the test and verify failure**

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/councils/model/councilViewMode.test.mjs
```

Expected: FAIL because the transition helper does not exist.

- [ ] **Step 3: Add a narrow customization seam to the shared surface**

Extend `WorkspaceConversationSurface` with `conversationKey`, `conversationKind`, and optional `canvas` props. Keep its existing normal-channel behavior. Use an effect keyed only by Council entry identity to call `setConversationMode('canvas')`; do not reset mode on timeline updates or rerenders.

- [ ] **Step 4: Branch the channel route**

When `activeChannel.conversationKind === 'council'`, render `CouncilScreen`; otherwise keep the current `ChannelScreen` path byte-for-byte equivalent. Preserve deep-link loading and missing-channel behavior.

- [ ] **Step 5: Run tests and commit**

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/councils/model/councilViewMode.test.mjs
pnpm typecheck
git add desktop/src/features/councils/ui/CouncilScreen.tsx desktop/src/app/routes/ChannelRouteScreen.tsx desktop/src/features/workspace/ui/WorkspaceConversationSurface.tsx desktop/src/features/councils/model/councilViewMode.ts desktop/src/features/councils/model/councilViewMode.test.mjs
git commit -s -m "feat(council): open Council channels in Canvas"
```

---

### Task 11: Port the spatial Council Canvas with canonical Galaxy orbs

**Files:**
- Create: `desktop/src/features/councils/model/councilLayout.ts`
- Create: `desktop/src/features/councils/model/councilLayout.test.mjs`
- Create: `desktop/src/features/councils/ui/CouncilCanvas.tsx`
- Create: `desktop/src/features/councils/ui/CouncilSeat.tsx`
- Create: `desktop/src/features/councils/ui/CouncilPromptBar.tsx`
- Create: `desktop/src/features/councils/ui/CouncilTimelineDrawer.tsx`
- Create: `desktop/src/features/councils/ui/CouncilRunStatus.tsx`
- Reuse: `desktop/src/features/workspace/ui/GalaxyOrb.tsx`
- Reference only: `/private/tmp/llm-council-inspect/src/modules/agents/components/spatial/AgentsSpatialScene.tsx`
- Reference only: `/private/tmp/llm-council-inspect/src/modules/agents/components/spatial/buildCouncilPreviewSpatialGraph.ts`

**Interfaces:**
- Consumes: shared `CouncilRunView`, config seat order, agent profiles/status, start/cancel mutations.
- Produces: accessible responsive spatial stage; no separate Council state store.

- [ ] **Step 1: Write failing pure layout tests**

For 3, 4, 5, 8, and 12 seats, assert unique bounded positions, mirrored arc ordering, Eldest elevated/centered, stable output for the same seat IDs, and a compact layout below the mobile breakpoint.

- [ ] **Step 2: Run the test and verify failure**

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/councils/model/councilLayout.test.mjs
```

Expected: FAIL because the layout module does not exist.

- [ ] **Step 3: Port the visual hierarchy, not the standalone renderer**

Translate the reference's arc, elevated Eldest, active-stage emphasis, speech bubble, and progress rail into deterministic DOM coordinates. Render every seat as a semantic button containing the canonical `GalaxyOrb`, agent name, role, stage state, and retry/error indicator. Use Buzz color/radius/shadow tokens; do not copy standalone theme constants or orb code.

- [ ] **Step 4: Add the shared run controls**

Place the prompt bar at the lower Canvas edge. Disable start while a non-terminal run exists. Show Cancel during active stages. Seat selection opens detail in the timeline drawer. The drawer shows prompt, opinions, reviews, synthesis, timestamps, partial/failure information from the shared reducer.

- [ ] **Step 5: Add responsive and reduced-motion behavior**

On narrow surfaces, keep the spatial stage above a bottom-sheet timeline; never hide seats behind the composer. Under `prefers-reduced-motion`, replace orbit/transition animation with opacity/state changes. Keyboard order follows config seat order, not absolute screen position.

- [ ] **Step 6: Run tests, typecheck, and commit**

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/councils/model/councilLayout.test.mjs
pnpm typecheck
git add desktop/src/features/councils/model/councilLayout.ts desktop/src/features/councils/model/councilLayout.test.mjs desktop/src/features/councils/ui/CouncilCanvas.tsx desktop/src/features/councils/ui/CouncilSeat.tsx desktop/src/features/councils/ui/CouncilPromptBar.tsx desktop/src/features/councils/ui/CouncilTimelineDrawer.tsx desktop/src/features/councils/ui/CouncilRunStatus.tsx
git commit -s -m "feat(council): add spatial Council Canvas"
```

---

### Task 12: Add the pure Council Chat over the same timeline

**Files:**
- Create: `desktop/src/features/councils/ui/CouncilChat.tsx`
- Create: `desktop/src/features/councils/ui/CouncilReviewGroup.tsx`
- Create: `desktop/src/features/councils/ui/CouncilChat.test.mjs`
- Modify: `desktop/src/features/councils/ui/CouncilScreen.tsx`

**Interfaces:**
- Consumes: the same `CouncilRunView` and mutations as Canvas.
- Produces: linear, keyboard-accessible Chat with collapsed reviews by default.

- [ ] **Step 1: Write failing component tests**

Assert the initial render shows the user prompt, opinions, stage/status markers, and synthesis; reviews are represented by a collapsed disclosure with the successful/expected count; expanding reveals anonymized review labels; partial and terminal errors have distinct copy; start/cancel controls invoke the same mutations as Canvas.

- [ ] **Step 2: Run the focused test and verify failure**

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/councils/ui/CouncilChat.test.mjs
```

Expected: FAIL because Chat components do not exist.

- [ ] **Step 3: Implement a pure Council conversation surface**

Render stage dividers and contribution cards directly from the reducer. Do not mount the normal channel composer or expose raw 44301 agent-request payloads. Reuse `CouncilPromptBar` and `CouncilRunStatus`, preserving one mutation and one source of truth across views.

- [ ] **Step 4: Wire the Chat/Canvas switch**

Pass `CouncilCanvas` as the surface canvas and `CouncilChat` as its chat child. Verify changing views does not refetch into a different cache key, reset expanded review state for the active run, or start/cancel twice.

- [ ] **Step 5: Run tests and commit**

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/councils/ui/CouncilChat.test.mjs
pnpm typecheck
git add desktop/src/features/councils/ui/CouncilChat.tsx desktop/src/features/councils/ui/CouncilReviewGroup.tsx desktop/src/features/councils/ui/CouncilChat.test.mjs desktop/src/features/councils/ui/CouncilScreen.tsx
git commit -s -m "feat(council): add shared-timeline Chat mode"
```

---

### Task 13: Prove end-to-end durability, failure behavior, and visual acceptance

**Files:**
- Modify: `desktop/src/testing/e2eBridge.ts`
- Modify: `desktop/tests/e2e/deins-workspace.spec.ts`
- Create: `crates/buzz-relay/tests/council_e2e.rs`
- Create: `docs/nips/NIP-CO.md`

**Interfaces:**
- Consumes: full Council protocol, relay restart hook, deterministic fake managed-agent responses, Desktop route/UI.
- Produces: executable acceptance evidence for the approved design.

- [ ] **Step 1: Add a relay protocol integration test**

Create a private Council channel with owner + three managed agents, publish config/run, return two opinions and one failed opinion, return partial reviews, return Eldest synthesis, and assert the final status is `partial` + `completed` semantics as defined by the reducer. Reconnect and query history to prove every visible item is durable and `h`-scoped.

- [ ] **Step 2: Add restart and cancellation integration tests**

Restart the engine after first-opinion acceptance and assert it resumes at missing work only. Race cancellation against a late contribution and assert cancellation remains terminal. Assert a second community cannot query, contribute to, or claim the run even with the same run UUID.

- [ ] **Step 3: Add Desktop acceptance flow**

Automate: Spaces -> plus Council -> select three managed agents -> choose Eldest -> create -> Canvas is visible -> submit prompt -> observe opinion/review/synthesis stages -> switch to Chat -> reviews are collapsed -> expand reviews -> navigate away/back -> Canvas is selected again.

- [ ] **Step 4: Add deterministic failure flows**

Cover insufficient opinions, partial reviews, Eldest terminal failure, agent unavailable, and owner cancellation. Assert each has distinct copy and retry state, and a failed prompt remains available for resubmission.

- [ ] **Step 5: Run focused end-to-end verification**

```bash
. ./bin/activate-hermit
cargo test -p buzz-relay --test council_e2e -- --nocapture
cd desktop
pnpm playwright test tests/e2e/deins-workspace.spec.ts --grep "Council"
```

Expected: PASS, including restart/resume and Canvas-default assertions.

- [ ] **Step 6: Perform visual and accessibility inspection**

Run the Desktop app, capture wide and narrow Council Canvas/Chat screenshots, and compare against the approved reference strengths: arc hierarchy, elevated Eldest, stage readability, canonical Galaxy orbs, and unobstructed prompt bar. Verify keyboard traversal, disclosure labels, focus visibility, and reduced-motion behavior.

- [ ] **Step 7: Run the full repository gates**

```bash
. ./bin/activate-hermit
just ci
cd desktop
pnpm check
pnpm typecheck
pnpm test
```

Expected: all commands PASS. If a pre-existing unrelated failure remains, document its exact command/output and prove every Council-focused command passes.

- [ ] **Step 8: Update the protocol registry and commit acceptance work**

Document the six kinds, signers, required tags, schemas, authorization rules, and restart semantics in the existing event registry. Then:

```bash
git status --short
git diff --check
git add desktop/src/testing/e2eBridge.ts desktop/tests/e2e/deins-workspace.spec.ts crates/buzz-relay/tests/council_e2e.rs docs/nips/NIP-CO.md
git commit -s -m "test(council): verify durable Council experience"
```

The protocol document is intentionally isolated in `docs/nips/NIP-CO.md`; do not stage unrelated documentation.

---

## Final Self-Review Checklist

- [ ] Search for placeholders and accidental fixture remnants:

```bash
rg -n 'TODO|TBD|FIXME|COUNCIL_ENTRIES|mock council|fixture council' \
  crates/buzz-council crates/buzz-core/src/council.rs crates/buzz-db/src/council.rs \
  crates/buzz-acp/src/council.rs desktop/src/features/councils
```

Expected: no unresolved placeholders or Council fixtures.

- [ ] Verify protocol constant parity:

```bash
rg -n '30178|44300|44301|44302|44303|44304' \
  crates/buzz-core/src/kind.rs desktop/src/shared/constants/kinds.ts docs
```

Expected: the same six meanings everywhere.

- [ ] Verify architecture boundaries:

```bash
rg -n 'openai|anthropic|openrouter|reqwest.*chat|completion' crates/buzz-council crates/buzz-relay/src/council_sink.rs
```

Expected: no model-provider calls in coordinator or relay Council code.

- [ ] Verify the product decisions manually: private stream classification; managed-agent seats only; exactly one Eldest; minimum three; one mode; Canvas on every entry; Chat available; reviews collapsed; same timeline in both views; durable cancel/restart; no fallback synthesizer.

- [ ] Inspect `git status --short` and every task commit. Confirm unrelated pre-existing changes were neither reverted nor included.
