# Functional Agent Conversations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the dashboard chat fixtures with real managed-agent conversations that stream messages and tools, survive in Recent Chats, and promote losslessly to Spaces when a third member is added.

**Architecture:** A personal agent chat is a private NIP-29 stream channel carrying a durable `conversation_kind=personal_agent` classification. The existing channel message, membership, managed-agent, and observer paths remain authoritative; only terminal tool summaries gain a new durable channel-scoped event kind. The same channel ID is retained when membership reaches three and the personal classification is cleared.

**Tech Stack:** Rust (`buzz-core`, `buzz-db`, `buzz-sdk`, `buzz-relay`, `buzz-acp`, Tauri), PostgreSQL/SQLx migrations, Nostr/NIP-29 events, React 19, TypeScript, TanStack Query/Router, Node test runner, Playwright.

## Global Constraints

- Design authority: `docs/superpowers/specs/2026-08-01-functional-agent-conversations-design.md`.
- A personal chat is private and has exactly two members: the current human and one managed agent.
- Humans and agents are equal members; adding any third member permanently promotes the same channel to Spaces.
- Personal chats appear only in Recent Chats; promoted chats appear only in normal Spaces/channel navigation.
- Do not create a second send, subscription, storage, or agent-start path.
- Token deltas remain ephemeral; completed assistant messages and terminal tool summaries are relay-persisted.
- Never persist raw observer payloads, credentials, secrets, private keys, or unrestricted environment data.
- Keep the cursor-orb overlay, manual chat rename/archive/delete, and team-to-personal demotion out of scope.
- Preserve unrelated working-tree changes. Stage exact task files only.
- At plan-writing time, unrelated local edits existed in `CommunityRail.tsx`,
  `workspaceNavigation.ts`, `WorkspaceGlobalActions.tsx`,
  `WorkspaceConversationSurface.tsx`, `resources/PluginsScreen.tsx`, and
  `AgentTerminalChat.tsx`. Re-run `git status --short` because parallel work may
  add more. Before editing an overlapping file, inspect its current diff and
  preserve those changes; do not attribute them to this feature or stage them
  in a task commit unless the feature's own hunks can be isolated explicitly.
- Activate Hermit before Rust commands and Git hooks: `. ./bin/activate-hermit`.
- Every commit must use `git commit -s` for DCO sign-off.
- Do not introduce `unsafe`, production `unwrap()`, or production `expect()`.

## Starting State

- Read `docs/superpowers/plans/2026-08-01-agents-chats-functional-handoff.md`
  for the fixture break, existing working primitives, and keyring investigation.
- Treat `docs/superpowers/specs/2026-08-01-functional-agent-conversations-design.md`
  (commit `214d5720`) as product and architecture authority if implementation
  details become ambiguous.
- The navbar synchronization and dashboard panel width/expand fixes are already
  committed before this plan. Do not reimplement or claim them as part of this
  feature.
- The earlier handoff's `3941/3941` Desktop result predates this implementation
  and is only a baseline. Task 12 must produce fresh results.
- Do not reset, rebase away, or overwrite newer parallel commits such as the
  Spaces council-channel design. Always implement on the current branch tip.

## File and Responsibility Map

### Relay-backed conversation classification

- Create `migrations/0027_channel_conversation_kind.sql` — nullable canonical channel classification.
- Modify `crates/buzz-core/src/channel.rs` — shared `ChannelConversationKind` enum.
- Modify `crates/buzz-db/src/channel.rs` — store/query/update `conversation_kind`.
- Modify `crates/buzz-db/src/migration.rs` — migration manifest assertions.
- Modify `crates/buzz-sdk/src/builders.rs` — create/edit tags for the classification.
- Modify `crates/buzz-relay/src/handlers/ingest.rs` — validate create/edit values.
- Modify `crates/buzz-relay/src/handlers/side_effects.rs` — persist the value and emit it in kind 39000 discovery.
- Modify `desktop/src-tauri/src/events.rs` — desktop create/edit event builders.
- Modify `desktop/src-tauri/src/models.rs` and `nostr_convert.rs` — native channel projection.
- Modify `desktop/src-tauri/src/commands/channels.rs` — Tauri create/update inputs.
- Modify `desktop/src/shared/api/types.ts` and `tauriChannels.ts` — TypeScript contract.

### Workspace conversation behavior

- Create `desktop/src/features/workspace/model/personalAgentConversations.ts` — title, classification, sorting, visibility, promotion predicates.
- Create `desktop/src/features/workspace/model/personalChatSetupMachine.ts` — pure resumable setup state machine.
- Create `desktop/src/features/workspace/model/usePersonalChatController.ts` — existing mutation orchestration.
- Modify `WorkspaceShellContext.tsx` — hold only real active channel/setup/view state.
- Modify `workspaceAgentRoster.ts`, `useWorkspaceAgents.ts`, `RequestedAgentCreateDialogs.tsx`, and `WorkspaceSurfaceBars.tsx` — all managed agents in the roster and post-create selection.
- Modify `WorkspaceComposer.tsx`, `HomeDashboard.tsx`, and `SpacesDashboard.tsx` — async submit and failure preservation.
- Modify `WorkspaceSidebarNav.tsx` and `AppShell.tsx` — real Recent Chats and normal-sidebar exclusion.
- Modify `WorkspaceDashboardLayout.tsx`, `AgentTerminalChat.tsx`, and `app/routes/chats.$chatId.tsx` — real channel rendering and sending.
- Delete `desktop/src/features/workspace/model/workspaceChats.ts` after all references are removed; retain unrelated fixtures in `workspaceResourceData.ts` but remove `RECENT_CHATS`.

### Streaming and durable tool activity

- Create `crates/buzz-core/src/agent_tool_activity.rs` — normalized safe payload, validation, redaction helpers.
- Modify `crates/buzz-core/src/kind.rs` and `lib.rs` — `KIND_AGENT_TOOL_ACTIVITY = 44201`.
- Modify `crates/buzz-sdk/src/builders.rs` — signed channel-scoped tool-activity builder.
- Create `crates/buzz-acp/src/tool_activity.rs` — terminal observer update normalization and best-effort publisher.
- Modify `crates/buzz-acp/src/lib.rs` — publish once per terminal tool update alongside observer frames.
- Modify `crates/buzz-relay/src/handlers/ingest.rs` — channel scope and payload validation.
- Modify `desktop/src-tauri/src/commands/channel_window.rs` and `messages.rs` — include kind 44201 in channel history.
- Modify `desktop/src/shared/constants/kinds.ts` — live/history kind sets and unread exclusion.
- Create `desktop/src/features/workspace/model/agentConversationTimeline.ts` — merge persisted messages, live transcript items, and durable tool summaries.
- Create `desktop/src/features/workspace/ui/chat/AgentConversationTimeline.tsx` — focused personal-chat renderer.
- Create `desktop/src/features/messages/ui/AgentToolActivityCard.tsx` — shared durable/live tool block.
- Modify `agentSessionTypes.ts` and `agentSessionTranscript.ts` — expose the ACP
  tool-call ID needed to reconcile live and durable representations.
- Modify `formatTimelineMessages.ts`, `messages/types.ts`, `MessageRow.tsx`, and `AgentTurnActivity.tsx` — promoted-channel rendering without duplicates.

### Promotion and acceptance

- Create `desktop/src/features/workspace/model/usePersonalConversationPromotion.ts` — eventual classification cleanup for 3+ member channels.
- Modify `WorkspaceWindowActions.tsx`, `AgentTerminalChat.tsx`, and `MembersSidebar.tsx` — expose the existing unified people/agent member dialog.
- Modify `desktop/src/testing/e2eBridge.ts` and `desktop/tests/e2e/deins-workspace.spec.ts` — deterministic end-to-end acceptance.
- Modify `desktop/src-tauri/src/managed_agents/storage.rs`, `storage_tests.rs`,
  `runtime.rs`, `runtime_commands.rs`, and `restore.rs` — retain the exact
  keyring hydration failure and carry it to every spawn boundary.

---

### Task 1: Persist personal-conversation classification end to end

**Files:**
- Create: `migrations/0027_channel_conversation_kind.sql`
- Modify: `crates/buzz-core/src/channel.rs`
- Modify: `crates/buzz-db/src/channel.rs`
- Modify: `crates/buzz-db/src/migration.rs`
- Modify: `crates/buzz-sdk/src/builders.rs`
- Modify: `crates/buzz-relay/src/handlers/ingest.rs`
- Modify: `crates/buzz-relay/src/handlers/side_effects.rs`
- Test: inline `#[cfg(test)]` modules in the files above

**Interfaces:**
- Produces: `ChannelConversationKind::PersonalAgent`, serialized as `personal_agent`.
- Produces: `ChannelRecord.conversation_kind: Option<String>`.
- Produces: create tag `['conversation_kind', 'personal_agent']` and edit clear tag `['conversation_kind', '']`.
- Consumes: existing kind 9007 create and kind 9002 edit-metadata flows.

- [ ] **Step 1: Write failing enum and builder tests**

Add core tests that pin parsing and rejection:

```rust
#[test]
fn conversation_kind_round_trips() {
    let kind: ChannelConversationKind = "personal_agent".parse().unwrap();
    assert_eq!(kind, ChannelConversationKind::PersonalAgent);
    assert_eq!(kind.as_str(), "personal_agent");
    assert!("team".parse::<ChannelConversationKind>().is_err());
}
```

Extend SDK builder tests so create emits the tag, update emits an empty value to clear it, and unknown values cannot be constructed.

- [ ] **Step 2: Run the focused tests and verify failure**

Run:

```bash
. ./bin/activate-hermit
cargo test -p buzz-core channel::tests::conversation_kind_round_trips
cargo test -p buzz-sdk conversation_kind
```

Expected: FAIL because `ChannelConversationKind` and the new builder parameters do not exist.

- [ ] **Step 3: Add the canonical enum and SQL migration**

Add to `crates/buzz-core/src/channel.rs`:

```rust
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ChannelConversationKind {
    PersonalAgent,
}

impl ChannelConversationKind {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::PersonalAgent => "personal_agent",
        }
    }
}

impl FromStr for ChannelConversationKind {
    type Err = String;

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        match value {
            "personal_agent" => Ok(Self::PersonalAgent),
            other => Err(format!("unknown channel conversation kind: {other:?}")),
        }
    }
}
```

Create `migrations/0027_channel_conversation_kind.sql`:

```sql
ALTER TABLE channels
ADD COLUMN conversation_kind TEXT NULL
CHECK (conversation_kind IS NULL OR conversation_kind = 'personal_agent');
```

Update `migration.rs` to expect 27 migrations and assert migration 27 contains `conversation_kind` and `personal_agent`.

- [ ] **Step 4: Thread the field through the database**

Add `conversation_kind: Option<String>` to `ChannelRecord`. Add an optional `conversation_kind: Option<ChannelConversationKind>` argument to both create functions. Add `conversation_kind: Option<Option<String>>` to `ChannelUpdate`; outer `None` means unchanged and `Some(None)` clears it.

Update every `channels` INSERT and SELECT in `channel.rs`. Use this exact validation before dynamic SQL binding:

```rust
if let Some(Some(value)) = updates.conversation_kind.as_ref() {
    value
        .parse::<buzz_core::channel::ChannelConversationKind>()
        .map_err(DbError::InvalidData)?;
}
```

Use `rg -n "ttl_seconds, ttl_deadline|INSERT INTO channels" crates/buzz-db/src/channel.rs` to find every projection; missing even one SELECT will fail `row_to_channel_record` at runtime.

- [ ] **Step 5: Persist and re-emit the Nostr tag**

Extend create handling in `ingest.rs` and `handle_create_group` to parse the optional tag with the core enum and pass it to DB creation. Extend `handle_edit_metadata` with:

```rust
"conversation_kind" => {
    let next = if val.is_empty() {
        None
    } else {
        Some(val.parse::<ChannelConversationKind>()?.as_str().to_string())
    };
    state.db.update_channel(
        tenant.community(),
        channel_id,
        ChannelUpdate {
            conversation_kind: Some(next),
            ..Default::default()
        },
    ).await?;
}
```

In `emit_group_discovery_events`, emit `['conversation_kind', value]` only when the DB value is non-null.

- [ ] **Step 6: Add relay and DB regression tests**

Tests must cover:

- create with `personal_agent` persists it;
- kind 39000 discovery re-emits it;
- edit with empty value clears it;
- create/edit with any other non-empty value is rejected before storage;
- ordinary channels remain `NULL` and unchanged.

- [ ] **Step 7: Run focused backend tests**

Run:

```bash
. ./bin/activate-hermit
cargo test -p buzz-core channel::tests
cargo test -p buzz-sdk conversation_kind
cargo test -p buzz-db migration::tests
cargo test -p buzz-relay conversation_kind
```

Expected: PASS.

- [ ] **Step 8: Commit Task 1**

```bash
git add migrations/0027_channel_conversation_kind.sql crates/buzz-core/src/channel.rs crates/buzz-db/src/channel.rs crates/buzz-db/src/migration.rs crates/buzz-sdk/src/builders.rs crates/buzz-relay/src/handlers/ingest.rs crates/buzz-relay/src/handlers/side_effects.rs
git commit -s -m "feat(channels): persist personal conversation kind"
```

---

### Task 2: Expose conversation classification to Desktop and derive navigation

**Files:**
- Modify: `desktop/src-tauri/src/events.rs`
- Modify: `desktop/src-tauri/src/models.rs`
- Modify: `desktop/src-tauri/src/nostr_convert.rs`
- Modify: `desktop/src-tauri/src/commands/channels.rs`
- Modify: `desktop/src/shared/api/types.ts`
- Modify: `desktop/src/shared/api/tauriChannels.ts`
- Create: `desktop/src/features/workspace/model/personalAgentConversations.ts`
- Create: `desktop/src/features/workspace/model/personalAgentConversations.test.mjs`
- Modify: `desktop/src/features/workspace/ui/WorkspaceSidebarNav.tsx`
- Modify: `desktop/src/features/workspace/model/workspaceResourceData.ts`
- Modify: `desktop/src/app/AppShell.tsx`

**Interfaces:**
- Produces: `type ChannelConversationKind = 'personal_agent'`.
- Produces: `Channel.conversationKind: ChannelConversationKind | null`.
- Produces: `isPersonalAgentConversation`, `isPromotedPersonalConversation`, `selectRecentAgentConversations`, `deriveConversationTitle`.

- [ ] **Step 1: Write failing selector tests**

Create tests with a small `channel(overrides)` fixture and pin:

```javascript
assert.equal(isPersonalAgentConversation(channel({
  conversationKind: "personal_agent",
  memberCount: 2,
})), true);

assert.equal(isPersonalAgentConversation(channel({
  conversationKind: "personal_agent",
  memberCount: 3,
})), false);

assert.equal(selectSpaceChannels([channel({
  conversationKind: "personal_agent",
  memberCount: 1,
})]).length, 0);

assert.deepEqual(
  selectRecentAgentConversations([older, promoted, newest]).map((c) => c.id),
  [newest.id, older.id],
);

assert.equal(
  deriveConversationTitle("   Compare our pricing against competitors   "),
  "Compare our pricing against competitors",
);
```

Also pin deterministic fallback ordering when `lastMessageAt` ties and 48-character title truncation with an ellipsis.

- [ ] **Step 2: Run the selector test and verify failure**

Run:

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/personalAgentConversations.test.mjs
```

Expected: FAIL because the module and channel field do not exist.

- [ ] **Step 3: Extend native create/update and discovery projection**

Add optional `conversation_kind` to `ChannelInfo` and `ChannelDetailInfo`. Parse it from kind 39000 in both `channel_info_from_event` and `channel_detail_from_event`.

Extend Tauri create with `conversation_kind: Option<String>` and validate it through `ChannelConversationKind`. Extend `UpdateChannelInput` with the same double-option semantics as TTL:

```rust
#[serde(default, deserialize_with = "crate::util::double_option")]
pub conversation_kind: Option<Option<String>>,
```

Update `events::build_create_channel` and `events::build_update_channel` so they emit the tag. Pass `None` for all existing ordinary-channel call sites.

- [ ] **Step 4: Extend the TypeScript contract**

Use exact public types:

```ts
export type ChannelConversationKind = "personal_agent";

export type Channel = {
  // existing fields
  conversationKind: ChannelConversationKind | null;
};

export type CreateChannelInput = {
  // existing fields
  conversationKind?: ChannelConversationKind;
};

export type UpdateChannelInput = {
  // existing fields
  conversationKind?: ChannelConversationKind | null;
};
```

Map `conversation_kind` in `RawChannel` and `fromRawChannel`.

- [ ] **Step 5: Implement pure classification and sorting**

Create `personalAgentConversations.ts` with these signatures:

```ts
export const PERSONAL_AGENT_CONVERSATION_KIND = "personal_agent" as const;
export function isPersonalAgentConversation(channel: Channel): boolean;
export function isPromotedPersonalConversation(channel: Channel): boolean;
export function deriveConversationTitle(prompt: string): string;
export function selectRecentAgentConversations(
  channels: readonly Channel[],
): Channel[];
export function selectSpaceChannels(channels: readonly Channel[]): Channel[];
```

`isPersonalAgentConversation` requires the tag, `memberCount === 2`,
`channel.isMember === true`, and `archivedAt === null`.
`isPromotedPersonalConversation` means the tag remains but `memberCount >= 3`.
`selectSpaceChannels` excludes every personal-tagged channel with fewer than
three members, including a one-member channel whose attachment is still being
retried. It includes personal-tagged channels with three or more members
immediately. This prevents an incomplete setup from leaking into Spaces while
still making promotion navigation correct before metadata cleanup succeeds.

- [ ] **Step 6: Replace Recent Chat and normal-sidebar fixtures**

In `WorkspaceRecentChats`, call `useChannelsQuery()` and render `selectRecentAgentConversations(query.data ?? [])`. Route with the real channel ID. Render loading, error, and empty states without falling back to fixtures.

Remove only `RECENT_CHATS` and its type from `workspaceResourceData.ts`.

In `AppShell`, derive:

```ts
const spaceChannels = React.useMemo(
  () => selectSpaceChannels(memberChannels),
  [memberChannels],
);
const sidebarChannels = React.useMemo(
  () => spaceChannels.filter((channel) => channel.archivedAt === null),
  [spaceChannels],
);
```

Pass `spaceChannels` rather than all channels to sidebar search/browse presentation props. Keep the full React Query cache unchanged so sends and direct channel resolution continue to work.

- [ ] **Step 7: Run Desktop contract tests and typecheck**

Run:

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/personalAgentConversations.test.mjs
node --import ./test-loader.mjs --experimental-strip-types --test src/features/channels/hooks.test.mjs
pnpm typecheck
```

Expected: PASS.

- [ ] **Step 8: Commit Task 2**

```bash
git add desktop/src-tauri/src/events.rs desktop/src-tauri/src/models.rs desktop/src-tauri/src/nostr_convert.rs desktop/src-tauri/src/commands/channels.rs desktop/src/shared/api/types.ts desktop/src/shared/api/tauriChannels.ts desktop/src/features/workspace/model/personalAgentConversations.ts desktop/src/features/workspace/model/personalAgentConversations.test.mjs desktop/src/features/workspace/ui/WorkspaceSidebarNav.tsx desktop/src/features/workspace/model/workspaceResourceData.ts desktop/src/app/AppShell.tsx
git commit -s -m "feat(workspace): derive recent chats from channels"
```

---

### Task 3: Make every created managed agent selectable immediately

**Files:**
- Modify: `desktop/src/features/workspace/model/workspaceAgentRoster.ts`
- Modify: `desktop/src/features/workspace/model/workspaceAgentRoster.test.mjs`
- Create: `desktop/src/features/workspace/model/workspaceAgentSelection.ts`
- Create: `desktop/src/features/workspace/model/workspaceAgentSelection.test.mjs`
- Modify: `desktop/src/features/workspace/model/useWorkspaceAgents.ts`
- Modify: `desktop/src/features/workspace/model/WorkspaceShellContext.tsx`
- Modify: `desktop/src/features/workspace/ui/WorkspaceSurfaceBars.tsx`
- Modify: `desktop/src/features/agents/ui/RequestedAgentCreateDialogs.tsx`

**Interfaces:**
- Produces: `WorkspaceAgent.id === ManagedAgent.pubkey` and `personaId: string | null`.
- Produces: `createdAgentSelectionId(response): string | null`.
- Produces: post-create selection through `setActiveAgentId(created.agent.pubkey)` only when `spawnError === null`.

- [ ] **Step 1: Replace roster fixture expectations with failing all-agent tests**

Extend `workspaceAgentRoster.test.mjs` to prove:

- all agents on the active relay are returned, even when the Welcome Team is incomplete;
- conductor sorts first, Welcome Team specialists follow starter order, custom agents follow by `createdAt` then pubkey;
- agents from another relay are excluded;
- every roster ID is the managed-agent pubkey, so two instances linked to one persona cannot collide.

- [ ] **Step 2: Run the roster test and verify failure**

Run `cd desktop && node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/workspaceAgentRoster.test.mjs`.

Expected: FAIL because the current implementation returns an empty roster unless all five starters exist and uses persona IDs as IDs.

- [ ] **Step 3: Implement the all-agent roster**

Change `WorkspaceAgent` to:

```ts
export type WorkspaceAgent = {
  id: string; // managed-agent pubkey
  pubkey: string;
  personaId: string | null;
  name: string;
  tone: string;
  online: boolean;
  conductor: boolean;
};
```

Filter by exact active-community `relayUrl`, derive conductor from `CONDUCTOR_PERSONA_ID`, retain deterministic tone from `personaId ?? pubkey`, and never require a complete starter set.

Initialize `activeAgentId` to an empty string. Add an effect in `WorkspaceShellProvider` or `useWorkspaceAgents` consumer that selects the conductor when the current pubkey is absent from the active roster, otherwise selects the first available agent.

- [ ] **Step 4: Open the real creation dialog from the agent bar**

Change `WorkspaceSurfaceBars` from `goAgents()` to `requestOpenCreateAgent()`. Do not navigate away from the dashboard.

Create and test this pure guard so a failed spawn can never become the active
dashboard agent:

```ts
export function createdAgentSelectionId(
  created: CreateManagedAgentResponse | null,
): string | null {
  return created && created.spawnError === null ? created.agent.pubkey : null;
}
```

In `RequestedAgentCreateDialogs`, read `useOptionalWorkspaceShell()`. Add an effect:

```ts
React.useEffect(() => {
  const pubkey = createdAgentSelectionId(personas.createdAgent);
  if (pubkey) shell?.setActiveAgentId(pubkey);
}, [personas.createdAgent, shell]);
```

The existing create flow remains authoritative for persona persistence, runtime selection, instance creation, start, query invalidation, and error copy.

- [ ] **Step 5: Run tests and typecheck**

Run:

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/workspaceAgentRoster.test.mjs
node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/workspaceAgentSelection.test.mjs
node --import ./test-loader.mjs --experimental-strip-types --test src/features/agents/ui/agentCreateIntent.test.mjs
pnpm typecheck
```

Expected: PASS.

- [ ] **Step 6: Commit Task 3**

```bash
git add desktop/src/features/workspace/model/workspaceAgentRoster.ts desktop/src/features/workspace/model/workspaceAgentRoster.test.mjs desktop/src/features/workspace/model/workspaceAgentSelection.ts desktop/src/features/workspace/model/workspaceAgentSelection.test.mjs desktop/src/features/workspace/model/useWorkspaceAgents.ts desktop/src/features/workspace/model/WorkspaceShellContext.tsx desktop/src/features/workspace/ui/WorkspaceSurfaceBars.tsx desktop/src/features/agents/ui/RequestedAgentCreateDialogs.tsx
git commit -s -m "feat(workspace): select newly created agents"
```

---

### Task 4: Build a resumable personal-chat setup state machine

**Files:**
- Create: `desktop/src/features/workspace/model/personalChatSetupMachine.ts`
- Create: `desktop/src/features/workspace/model/personalChatSetupMachine.test.mjs`
- Modify: `desktop/src/features/workspace/ui/dashboard/WorkspaceComposer.tsx`

**Interfaces:**
- Produces: `PersonalChatSetupState`, `PersonalChatSetupAction`, `reducePersonalChatSetup`.
- Produces: async `WorkspaceComposer.onSubmit(value): boolean | Promise<boolean>`.

- [ ] **Step 1: Write failing state-machine tests**

Pin the complete transition table:

```ts
export type PersonalChatSetupStage =
  | "idle"
  | "starting-agent"
  | "creating-channel"
  | "attaching-agent"
  | "sending"
  | "ready"
  | "error";
```

Tests must show that `begin` captures prompt and agent pubkey; stage completion
advances once; `channel-created` retains the real `Channel`; `failed` retains
prompt/channel and records `failedStage`; `retry` resumes at `failedStage`;
`sent` records the event ID; and a second `begin` while non-idle is rejected.
Also add `send-existing`: it is accepted only from `ready`, retains the channel
and agent, replaces the prompt, clears the prior event ID/error, and transitions
directly to `sending` without revisiting start/create/attach.

- [ ] **Step 2: Run and verify failure**

Run `cd desktop && node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/personalChatSetupMachine.test.mjs`.

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement the pure reducer**

Use this state shape:

```ts
export type PersonalChatSetupState = {
  requestId: string | null;
  prompt: string;
  agentPubkey: string | null;
  channel: Channel | null;
  sentEventId: string | null;
  stage: PersonalChatSetupStage;
  failedStage: Exclude<PersonalChatSetupStage, "idle" | "ready" | "error"> | null;
  error: string | null;
};
```

Keep the reducer free of React, Tauri, crypto, and time. Callers supply `requestId`.

- [ ] **Step 4: Make the composer await success before clearing**

Change the prop to:

```ts
onSubmit?: (value: string) => boolean | Promise<boolean>;
```

Track `isSubmitting`. Await the result; clear only when it is not `false`. Disable Enter/send while pending. If the callback rejects, retain the text and let the controller-owned error UI explain the failure.

- [ ] **Step 5: Add a component contract test helper**

Extract and test a pure `shouldClearComposer(result)` helper if the current Node harness cannot render React. Pin `false` => retain and `true`/`undefined` => clear.

- [ ] **Step 6: Run tests and typecheck**

Run:

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/personalChatSetupMachine.test.mjs
pnpm typecheck
```

Expected: PASS.

- [ ] **Step 7: Commit Task 4**

```bash
git add desktop/src/features/workspace/model/personalChatSetupMachine.ts desktop/src/features/workspace/model/personalChatSetupMachine.test.mjs desktop/src/features/workspace/ui/dashboard/WorkspaceComposer.tsx
git commit -s -m "feat(workspace): add resumable chat setup state"
```

---

### Task 5: Orchestrate agent start, channel creation, attachment, and send

**Files:**
- Create: `desktop/src/features/workspace/model/usePersonalChatController.ts`
- Create: `desktop/src/features/workspace/model/personalChatController.test.mjs`
- Modify: `desktop/src/features/workspace/model/WorkspaceShellContext.tsx`
- Modify: `desktop/src/features/workspace/ui/dashboard/HomeDashboard.tsx`
- Modify: `desktop/src/features/workspace/ui/dashboard/SpacesDashboard.tsx`
- Modify: `desktop/src/features/workspace/ui/dashboard/WorkspaceDashboardLayout.tsx`

**Interfaces:**
- Consumes: `startManagedAgent`, `useCreateChannelMutation`, `attachManagedAgentToChannel`, `useSendMessageMutation`.
- Produces: `sendPrompt(prompt): Promise<boolean>`, `retrySetup(): Promise<boolean>`, `closeConversation(): void`.
- Produces: shell `activeConversation: { channelId: string; agentPubkey: string } | null`.

- [ ] **Step 1: Write a failing dependency-injected orchestration test**

Keep network sequencing in an exported async function so Node tests can use fakes:

```ts
export type PersonalChatControllerDeps = {
  startAgent: (pubkey: string) => Promise<ManagedAgent>;
  createChannel: (input: CreateChannelInput) => Promise<Channel>;
  attachAgent: (channelId: string, agent: ManagedAgent) => Promise<void>;
  sendMessage: (channel: Channel, content: string) => Promise<RelayEvent>;
};

export async function advancePersonalChatSetup(
  state: PersonalChatSetupState,
  agent: ManagedAgent,
  deps: PersonalChatControllerDeps,
  dispatch: (action: PersonalChatSetupAction) => void,
): Promise<boolean>;
```

Tests must assert exact call order `start -> create -> attach -> send`, private
stream input, derived title, `conversationKind: 'personal_agent'`, and reuse of
an already-created channel after attachment/send failure. Assert that retry
never calls `createChannel` twice. Starting from a `ready` state, assert that a
second prompt calls only `send`, targets the original `Channel`, and never calls
start/create/attach.

- [ ] **Step 2: Run and verify failure**

Run `cd desktop && node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/personalChatController.test.mjs`.

Expected: FAIL because the controller does not exist.

- [ ] **Step 3: Implement the controller using existing primitives**

Rules:

- skip `startManagedAgent` for `running` or `deployed` agents;
- after explicit start, call `attachManagedAgentToChannel(channel.id, { agent: startedAgent, ensureRunning: false })`;
- create with `{ channelType: 'stream', visibility: 'private', conversationKind: 'personal_agent', name: deriveConversationTitle(prompt) }`;
- call `sendMessageMutation.mutateAsync({ targetChannel: channel, content: prompt })` so a lagged channels cache cannot lose the first send;
- record the returned event ID before returning `true`.

Use a ref-held in-flight promise so double Enter/click joins the same request instead of starting another channel.

`sendPrompt` has two explicit branches: with no active conversation it dispatches
`begin` and advances the full setup; with a ready active conversation it
dispatches `send-existing` and advances only the send stage. A failed subsequent
send retains its new prompt and retries against the same retained channel.

- [ ] **Step 4: Replace fixture shell state with real state**

Remove `prompts`, `buildDraftChat` assumptions, and synchronous `startChat`. The shell public contract becomes:

```ts
type ActiveWorkspaceConversation = {
  channelId: string;
  agentPubkey: string;
};

sendChatPrompt: (prompt: string) => Promise<boolean>;
retryChatSetup: () => Promise<boolean>;
chatSetup: PersonalChatSetupState;
activeConversation: ActiveWorkspaceConversation | null;
endChat: () => void;
```

`endChat` clears only view/controller state, `activeApp`, and expansion. It never deletes or archives a channel.

- [ ] **Step 5: Bind both dashboards and setup feedback**

Home and Spaces pass the same async `sendChatPrompt` to the composer. Use the selected workspace agent pubkey; reject with visible copy when no agent exists. Render stage-specific status and error copy in `WorkspaceDashboardLayout`, with a Retry button calling `retryChatSetup`.

- [ ] **Step 6: Run controller, existing workspace, and type tests**

Run:

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/personalChatController.test.mjs
node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/workspaceAgentRoster.test.mjs
pnpm typecheck
```

Expected: PASS.

- [ ] **Step 7: Commit Task 5**

```bash
git add desktop/src/features/workspace/model/usePersonalChatController.ts desktop/src/features/workspace/model/personalChatController.test.mjs desktop/src/features/workspace/model/WorkspaceShellContext.tsx desktop/src/features/workspace/ui/dashboard/HomeDashboard.tsx desktop/src/features/workspace/ui/dashboard/SpacesDashboard.tsx desktop/src/features/workspace/ui/dashboard/WorkspaceDashboardLayout.tsx
git commit -s -m "feat(workspace): create real dashboard agent chats"
```

---

### Task 6: Render and continue real channel conversations

**Files:**
- Create: `desktop/src/features/workspace/model/agentConversationTimeline.ts`
- Create: `desktop/src/features/workspace/model/agentConversationTimeline.test.mjs`
- Create: `desktop/src/features/workspace/ui/chat/AgentConversationTimeline.tsx`
- Modify: `desktop/src/features/workspace/ui/chat/AgentTerminalChat.tsx`
- Modify: `desktop/src/features/workspace/ui/dashboard/WorkspaceDashboardLayout.tsx`
- Modify: `desktop/src/app/routes/chats.$chatId.tsx`
- Delete: `desktop/src/features/workspace/model/workspaceChats.ts`

**Interfaces:**
- Produces: `AgentConversationEntry` message/tool/live types with stable `renderKey`.
- Consumes: `useChannelMessagesQuery`, `useChannelSubscription`, `useSendMessageMutation`, `useChannelMembersQuery`, `useManagedAgentsQuery`.

- [ ] **Step 1: Write failing persisted-message projection tests**

Pin `buildPersistedConversationEntries(events, currentPubkey, agentPubkey)` so:

- user messages are right-aligned entries;
- agent messages are unboxed assistant entries;
- optimistic and acknowledged copies reconcile by `localKey`/event ID;
- system/job rows are excluded from personal prose;
- ordering uses `created_at` and event ID as deterministic tie-breaker.

- [ ] **Step 2: Run and verify failure**

Run `cd desktop && node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/agentConversationTimeline.test.mjs`.

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement the shared channel-backed timeline component**

`AgentConversationTimeline` accepts:

```ts
type AgentConversationTimelineProps = {
  channel: Channel;
  agent: ManagedAgent;
};
```

It loads `useChannelMessagesQuery(channel)`, mounts `useChannelSubscription(channel)`, and renders loading/error/empty states plus stable message rows. Reuse Markdown for agent text and preserve the current user-bubble/agent-prose visual language.

Use `useAnchoredScroll` or the same bottom-follow contract: follow growth only while at bottom; preserve reading position after manual upward scroll.

- [ ] **Step 4: Change AgentTerminalChat to accept a real channel**

Replace the fixture prop with:

```ts
{
  channel: Channel;
  agent: ManagedAgent;
  composer?: ReactNode;
  onSend?: (content: string) => Promise<boolean>;
  variant?: "page" | "overlay";
  onClose?: () => void;
}
```

Use the agent's actual name/avatar/tone. The overlay receives the dashboard's
already-bound composer. The page route supplies `onSend`, implemented with
`useSendMessageMutation(channel, identity)` and
`mutateAsync({ targetChannel: channel, content })`; the internal page composer
passes that callback to `WorkspaceComposer` and therefore clears only after a
successful send. Treat `variant === "page" && !onSend` as a disabled composer,
not as a silent no-op.

- [ ] **Step 5: Resolve real channels in dashboard and route**

Dashboard: resolve `activeConversation.channelId` from `useChannelsQuery`; while the relay list catches up, use the controller-retained returned channel object. Route: resolve `$chatId` from the channel query and render explicit Loading, Not Found, or Not Available states. Never fall back to another conversation.

Resolve the personal agent by intersecting `channel.memberPubkeys` with `useManagedAgentsQuery()` for the active relay. If no managed agent matches, render an unavailable-agent state while leaving history readable.

- [ ] **Step 6: Remove fixtures**

After `rg -n "WORKSPACE_CHATS|buildDraftChat|findWorkspaceChat|WorkspaceChat" desktop/src` returns only the fixture file, delete `workspaceChats.ts`.

- [ ] **Step 7: Run tests and typecheck**

Run:

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/agentConversationTimeline.test.mjs
node --import ./test-loader.mjs --experimental-strip-types --test src/features/messages/lib/sendChannelBinding.test.mjs
pnpm typecheck
```

Expected: PASS and `rg` returns no chat fixture references.

- [ ] **Step 8: Commit Task 6**

```bash
git add desktop/src/features/workspace/model/agentConversationTimeline.ts desktop/src/features/workspace/model/agentConversationTimeline.test.mjs desktop/src/features/workspace/ui/chat/AgentConversationTimeline.tsx desktop/src/features/workspace/ui/chat/AgentTerminalChat.tsx desktop/src/features/workspace/ui/dashboard/WorkspaceDashboardLayout.tsx 'desktop/src/app/routes/chats.$chatId.tsx' desktop/src/features/workspace/model/workspaceChats.ts
git commit -s -m "feat(workspace): render real agent conversation history"
```

---

### Task 7: Publish safe durable terminal tool activity

**Files:**
- Create: `crates/buzz-core/src/agent_tool_activity.rs`
- Modify: `crates/buzz-core/src/lib.rs`
- Modify: `crates/buzz-core/src/kind.rs`
- Modify: `crates/buzz-sdk/src/builders.rs`
- Create: `crates/buzz-acp/src/tool_activity.rs`
- Modify: `crates/buzz-acp/src/lib.rs`
- Modify: `crates/buzz-relay/src/handlers/ingest.rs`

**Interfaces:**
- Produces: `KIND_AGENT_TOOL_ACTIVITY: u32 = 44201`.
- Produces: `AgentToolActivityPayload` and `AgentToolActivityStatus::{Completed, Failed}`.
- Produces: one signed kind 44201 event per terminal `(channel, session, turn, tool)` key.

- [ ] **Step 1: Write failing core payload and redaction tests**

Use an allowlisted payload, not arbitrary JSON:

```rust
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AgentToolActivityPayload {
    pub schema_version: u8,
    pub tool_name: String,
    pub title: String,
    pub status: AgentToolActivityStatus,
    pub started_at: String,
    pub completed_at: String,
    pub duration_ms: u64,
    pub input_summary: Option<String>,
    pub output_summary: Option<String>,
}
```

Tests must reject missing/oversized identifiers, non-terminal status, more than
4096 UTF-8 bytes per summary, and unknown top-level fields. Pin this exact
validation contract: `schema_version == 1`; tool name and title are trimmed,
non-empty, at most 256 UTF-8 bytes, and contain no ASCII control characters;
session/turn/tool tag values are non-empty and at most 256 UTF-8 bytes;
timestamps are RFC 3339; completion is not earlier than start; and
`duration_ms` is at most seven days. Pin redaction for `Authorization: Bearer`,
`api_key`, `token`, `password`, `secret`, `private_key`, `nsec`, and `.env`
assignment forms.

- [ ] **Step 2: Run and verify failure**

Run `cargo test -p buzz-core agent_tool_activity` after Hermit activation.

Expected: FAIL because the module and kind do not exist.

- [ ] **Step 3: Implement the core contract and kind invariants**

Add kind 44201 next to 44200, add it to `ALL_KINDS`, and add compile-time
assertions proving it is regular stored, non-replaceable, non-ephemeral, and
within `u16`. It is channel-readable, so do **not** add it to
`AUTHOR_ONLY_KINDS`, `RESULT_GATED_KINDS`, or `P_GATED_KINDS`.

Expose:

```rust
pub fn sanitize_tool_summary(value: &str) -> String;
pub fn validate_tool_activity_payload(
    content: &str,
) -> Result<AgentToolActivityPayload, String>;
```

Trim summaries after redaction at UTF-8 boundaries. Validation must deserialize with `#[serde(deny_unknown_fields)]`.

- [ ] **Step 4: Add the SDK builder**

Use exact tags:

```rust
pub fn build_agent_tool_activity(
    channel_id: Uuid,
    session_id: &str,
    turn_id: &str,
    tool_call_id: &str,
    payload: &AgentToolActivityPayload,
) -> Result<EventBuilder, SdkError>;
```

The builder emits `h`, `session`, `turn`, and `tool` exactly once and serializes only the validated payload.

- [ ] **Step 5: Normalize terminal ACP updates in buzz-acp**

Create `tool_activity.rs` with a pure function:

```rust
pub fn terminal_tool_activity_from_observer(
    event: &observer::ObserverEvent,
) -> Option<PendingToolActivity>;
```

Accept only `acp_read -> session/update -> tool_call_update` with status `completed` or `failed`, and require channel/session/turn/tool-call IDs. Extract display-safe title/tool name and string summaries, then call the core sanitizer.

In the existing observer publisher loop, keep a `HashSet<ToolActivityKey>` plus
insertion-order `VecDeque<ToolActivityKey>`, capped at 4096 keys; evict the
oldest key from both structures when the cap is exceeded. Best-effort publish
the signed durable event before/alongside the ephemeral observer frame. This
loop is already decoupled from the agent turn, so awaiting relay acceptance
there must not block the ACP request path. A publish failure must not suppress
the ephemeral frame; log channel/turn/tool IDs without logging content.

- [ ] **Step 6: Validate relay authorization and payload**

In `ingest.rs`:

- map 44201 to `Scope::MessagesWrite`;
- add it to `requires_h_channel_scope` and ensure it is not in
  `is_global_only_kind`;
- require the signer to be a current channel member through the normal channel authorization path;
- require exactly one `session`, `turn`, and `tool` tag;
- call `validate_tool_activity_payload` before storage.

- [ ] **Step 7: Add ACP and relay tests**

Pin terminal-only normalization, duplicate suppression, failed/completed status, redaction, missing channel rejection, non-member rejection, malformed content rejection, and successful stored channel-scoped ingestion.

- [ ] **Step 8: Run focused Rust tests**

Run:

```bash
. ./bin/activate-hermit
cargo test -p buzz-core agent_tool_activity
cargo test -p buzz-sdk builders::tests -- agent_tool_activity
cargo test -p buzz-acp tool_activity
cargo test -p buzz-relay tool_activity
```

Expected: PASS.

- [ ] **Step 9: Commit Task 7**

```bash
git add crates/buzz-core/src/agent_tool_activity.rs crates/buzz-core/src/lib.rs crates/buzz-core/src/kind.rs crates/buzz-sdk/src/builders.rs crates/buzz-acp/src/tool_activity.rs crates/buzz-acp/src/lib.rs crates/buzz-relay/src/handlers/ingest.rs
git commit -s -m "feat(agents): persist safe terminal tool activity"
```

---

### Task 8: Merge live token/tool streams with durable history

**Files:**
- Modify: `desktop/src-tauri/src/commands/channel_window.rs`
- Modify: `desktop/src-tauri/src/commands/messages.rs`
- Modify: `desktop/src/shared/constants/kinds.ts`
- Modify: `desktop/src/features/workspace/model/agentConversationTimeline.ts`
- Modify: `desktop/src/features/workspace/model/agentConversationTimeline.test.mjs`
- Create: `desktop/src/features/messages/ui/AgentToolActivityCard.tsx`
- Modify: `desktop/src/features/workspace/ui/chat/AgentConversationTimeline.tsx`
- Modify: `desktop/src/features/agents/ui/agentSessionTypes.ts`
- Modify: `desktop/src/features/agents/ui/agentSessionTranscript.ts`
- Modify: `desktop/src/features/agents/ui/agentSessionTranscript.test.mjs`
- Modify: `desktop/src/features/messages/types.ts`
- Modify: `desktop/src/features/messages/lib/formatTimelineMessages.ts`
- Modify: `desktop/src/features/messages/lib/formatTimelineMessages.test.mjs`
- Modify: `desktop/src/features/messages/ui/MessageRow.tsx`
- Modify: `desktop/src/features/workspace/ui/conversation/AgentTurnActivity.tsx`

**Interfaces:**
- Produces: `AgentToolActivity` TypeScript payload and parser.
- Produces: stable entry key `tool:${channelId}:${sessionId}:${turnId}:${toolCallId}` for both live and durable forms.
- Consumes: `useAgentTranscript(true, agent.pubkey)`.

- [ ] **Step 1: Write failing merge tests**

Extend timeline tests with a live executing `TranscriptItem`, a matching kind 44201 terminal event, and an assistant message. Assert:

- the executing tool is expanded;
- the durable completed event replaces the live tool under the same render key;
- partial assistant chunks grow one row in place;
- arrival of the persisted final agent message removes the partial duplicate;
- reconnect replay of the durable event does not duplicate it;
- tool rows remain ordered between the surrounding user and final assistant timestamps.

- [ ] **Step 2: Run and verify failure**

Run `cd desktop && node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/agentConversationTimeline.test.mjs`.

Expected: FAIL because kind 44201 and merge logic are absent.

- [ ] **Step 3: Include kind 44201 in native and TS channel windows**

Add `KIND_AGENT_TOOL_ACTIVITY` to both Rust `TIMELINE_KINDS` arrays and to `CHANNEL_TIMELINE_CONTENT_KINDS`/`CHANNEL_EVENT_KINDS`. Add it to `NON_CONVERSATIONAL_UNREAD_KINDS`; tool events must never create unread-message pills by themselves.

- [ ] **Step 4: Parse and render the shared tool card**

Add:

```ts
export type AgentToolActivity = {
  schemaVersion: 1;
  channelId: string;
  sessionId: string;
  turnId: string;
  toolCallId: string;
  toolName: string;
  title: string;
  status: "executing" | "completed" | "failed";
  startedAt: string;
  completedAt: string | null;
  durationMs: number | null;
  inputSummary: string | null;
  outputSummary: string | null;
};
```

`AgentToolActivityCard` opens automatically for `executing`, collapses by default for terminal states, displays status/duration, and exposes sanitized details inside a user-controlled disclosure.

The TypeScript parser validates `schemaVersion === 1`, all required strings,
terminal status, and finite non-negative duration before constructing a row. A
malformed kind 44201 event is skipped and logged by ID only; it must never fall
back to ordinary markdown rendering.

Add `toolCallId: string` to the `TranscriptItem` tool variant and populate it
directly from ACP `update.toolCallId` in both `tool_call` and
`tool_call_update`. For malformed live frames without an ID, retain the existing
`tool:${event.seq}` fallback for display, but the ACP durable publisher from
Task 7 must reject such a frame rather than persist an uncorrelatable event.

- [ ] **Step 5: Merge observer transcript items into personal chat**

In `AgentConversationTimeline`, subscribe to the selected agent's transcript. Filter strictly by `channelId`. Project only assistant `message` chunks and tool items; do not render raw frames or private chain-of-thought. Merge through the pure model function, never directly in JSX.

Use `tool:${channelId}:${sessionId}:${turnId}:${toolCallId}` for both the live
tool and durable event. A durable terminal event wins on a key collision. For
assistant prose, suppress a live partial when its `messageId` equals the
persisted event ID. If the ACP frame has no relay event ID, use only this strict
fallback: same channel and agent, normalized texts are equal, and the persisted
message timestamp is within two minutes after the live item. Do not suppress on
prefix-only or timestamp-only matches.

Use stable identifiers, not array indices. Announce streaming changes through one `aria-live="polite"` region without re-announcing the entire history.

- [ ] **Step 6: Preserve tool history after promotion**

Teach `formatTimelineMessages` to parse kind 44201 into a `TimelineMessage` with `toolActivity`. Teach `MessageRow` to render `AgentToolActivityCard` for that kind and suppress normal markdown/action/reaction controls.

Change `AgentTurnActivity` to render live `pending`/`executing` tool items only. Completed/failed tools come from durable kind 44201 rows, preventing the observer and channel event from appearing twice.

- [ ] **Step 7: Run timeline and type tests**

Run:

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/agentConversationTimeline.test.mjs
node --import ./test-loader.mjs --experimental-strip-types --test src/features/messages/lib/formatTimelineMessages.test.mjs
node --import ./test-loader.mjs --experimental-strip-types --test src/features/agents/ui/agentSessionTranscript.test.mjs
pnpm typecheck
```

Expected: PASS.

- [ ] **Step 8: Commit Task 8**

```bash
git add desktop/src-tauri/src/commands/channel_window.rs desktop/src-tauri/src/commands/messages.rs desktop/src/shared/constants/kinds.ts desktop/src/features/workspace/model/agentConversationTimeline.ts desktop/src/features/workspace/model/agentConversationTimeline.test.mjs desktop/src/features/messages/ui/AgentToolActivityCard.tsx desktop/src/features/workspace/ui/chat/AgentConversationTimeline.tsx desktop/src/features/agents/ui/agentSessionTypes.ts desktop/src/features/agents/ui/agentSessionTranscript.ts desktop/src/features/agents/ui/agentSessionTranscript.test.mjs desktop/src/features/messages/types.ts desktop/src/features/messages/lib/formatTimelineMessages.ts desktop/src/features/messages/lib/formatTimelineMessages.test.mjs desktop/src/features/messages/ui/MessageRow.tsx desktop/src/features/workspace/ui/conversation/AgentTurnActivity.tsx
git commit -s -m "feat(workspace): stream agent turns into conversations"
```

---

### Task 9: Promote a personal chat when any third member is added

**Files:**
- Create: `desktop/src/features/workspace/model/usePersonalConversationPromotion.ts`
- Create: `desktop/src/features/workspace/model/personalConversationPromotion.test.mjs`
- Modify: `desktop/src/features/workspace/ui/conversation/WorkspaceWindowActions.tsx`
- Modify: `desktop/src/features/workspace/ui/chat/AgentTerminalChat.tsx`
- Modify: `desktop/src/features/channels/ui/MembersSidebar.tsx`
- Modify: `desktop/src/app/AppShell.tsx`

**Interfaces:**
- Produces: `conversationKind: null` update for every personal-tagged channel with `memberCount >= 3`.
- Reuses: `MembersSidebar` unified people/agent search and `useUpdateChannelMutation`.

- [ ] **Step 1: Write failing promotion-decision tests**

Create a pure planner:

```ts
export function channelsNeedingConversationPromotion(
  channels: readonly Channel[],
  inFlightIds: ReadonlySet<string>,
): Channel[];
```

Pin personal+2 => none, personal+3 => one, ordinary+3 => none, archived personal+3 => still one (metadata must heal), and in-flight => excluded.

- [ ] **Step 2: Run and verify failure**

Run `cd desktop && node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/personalConversationPromotion.test.mjs`.

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Mount an eventual promotion reconciler**

Implement a hook mounted once in `AppShell`. It observes the full channel query, serially calls `updateChannel({ channelId, conversationKind: null })`, and invalidates channel/detail/member queries after success. Use bounded mutation retries; a later query refresh/remount must try again if the tag remains.

Navigation remains correct during failure because Task 2 classifies any personal-tagged channel with 3+ members as promoted immediately.

- [ ] **Step 4: Reuse the existing unified member dialog**

Add a `UsersRound` action to `WorkspaceWindowActions` when `onManageMembers` is supplied. In `AgentTerminalChat`, mount `MembersSidebar` with the real channel, current identity pubkey, and active relay URL.

Do not create separate human and agent dialogs. `MembersSidebar.handleAddSearchResult` already routes local managed agents through `attachManagedAgentToChannel(... ensureRunning: true)` and humans/provider identities through normal membership.

Add an optional `onMemberAdded(pubkey)` callback only if needed to force an immediate channel invalidation; classification persistence remains owned by the global reconciler.

- [ ] **Step 5: Test navigation exclusivity**

Extend selector tests to prove a personal-tagged 3-member channel is absent from Recent Chats and present in Spaces before the metadata-clear request finishes.

- [ ] **Step 6: Run tests and typecheck**

Run:

```bash
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/personalConversationPromotion.test.mjs
node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/personalAgentConversations.test.mjs
pnpm typecheck
```

Expected: PASS.

- [ ] **Step 7: Commit Task 9**

```bash
git add desktop/src/features/workspace/model/usePersonalConversationPromotion.ts desktop/src/features/workspace/model/personalConversationPromotion.test.mjs desktop/src/features/workspace/ui/conversation/WorkspaceWindowActions.tsx desktop/src/features/workspace/ui/chat/AgentTerminalChat.tsx desktop/src/features/channels/ui/MembersSidebar.tsx desktop/src/app/AppShell.tsx
git commit -s -m "feat(workspace): promote chats to team channels"
```

---

### Task 10: Surface the exact keyring hydration failure

**Files:**
- Modify: `desktop/src-tauri/src/managed_agents/storage.rs`
- Modify: `desktop/src-tauri/src/managed_agents/storage_tests.rs`
- Modify: `desktop/src-tauri/src/managed_agents/runtime.rs`
- Modify: `desktop/src-tauri/src/managed_agents/runtime_commands.rs`
- Modify: `desktop/src-tauri/src/managed_agents/restore.rs`

**Interfaces:**
- Produces: spawn refusal copy containing the exact `KeyStore::load` error when hydration failed.
- Preserves: fail-closed behavior and no private-key material in logs/errors.

- [ ] **Step 1: Write a failing outage-propagation test**

Replace the current outage-only assertion with:

```rust
#[test]
fn hydrate_reports_underlying_keyring_error_to_spawn_refusal() {
    let store = FakeKeyStore::unreachable();
    let mut records = vec![record_with_key("")];
    let failures = hydrate_keys_with(&store, &mut records);

    assert_eq!(
        failures.get("agent-pubkey").map(String::as_str),
        Some("keyring backend unreachable"),
    );
    let refusal = spawn_key_refusal(
        &records[0],
        failures.get("agent-pubkey").map(String::as_str),
    )
        .expect("empty key must be refused");
    assert!(refusal.contains("keyring backend unreachable"));
    assert!(!refusal.contains("nsec"));
}
```

Also test `Ok(None)` reports “no key found” rather than “keyring unreachable,” and successful hydration returns no failure.

- [ ] **Step 2: Run and verify failure**

Run:

```bash
. ./bin/activate-hermit
cargo test --manifest-path desktop/src-tauri/Cargo.toml managed_agents::storage_tests::hydrate_reports_underlying_keyring_error_to_spawn_refusal
```

Expected: FAIL because hydration currently returns `()` and refusal accepts no cause.

- [ ] **Step 3: Return a non-secret hydration report**

Introduce:

```rust
pub(crate) type KeyHydrationFailures = HashMap<String, String>;
```

`hydrate_keys_with` returns errors keyed by agent pubkey. `hydrate_keys` and the spawn-oriented load path carry this report to `spawn_agent_child`; ordinary list/display paths may discard it. Do not add the error to `ManagedAgentRecord` serialization and do not store it on disk.

Add a dedicated loader instead of changing the public list contract:

```rust
pub(crate) fn load_managed_agents_with_hydration(
    app: &AppHandle,
) -> Result<(Vec<ManagedAgentRecord>, KeyHydrationFailures), String>;
```

`load_managed_agents` delegates to this function and discards only the report.
Spawn-oriented callers use the tuple and look up the cause by pubkey. This
keeps list screens stable while preserving the cause for starts in the same
load operation.

Change refusal to:

```rust
pub(crate) fn spawn_key_refusal(
    record: &ManagedAgentRecord,
    hydration_error: Option<&str>,
) -> Option<String>;
```

When the key is empty, append `Underlying keyring error: {error}` after the generic refusal. Never include the keyring entry value.

- [ ] **Step 4: Thread the report through every spawn entry point**

Add `hydration_error: Option<&str>` to `spawn_agent_child` and pass it directly
to `spawn_key_refusal`. Update all three direct call sites found by
`rg -n "spawn_agent_child\\(" desktop/src-tauri/src/managed_agents`:

- `runtime.rs::start_managed_agent_process` accepts an optional cause from its
  caller and forwards it;
- `runtime_commands.rs::start_pair` uses
  `load_managed_agents_with_hydration`, then forwards
  `failures.get(&record.pubkey).map(String::as_str)`;
- the Phase-B launch restore in `restore.rs` retains the hydration report from
  its Phase-A load and forwards the matching cause into each worker closure.

Update every caller of `start_managed_agent_process` similarly. A path whose
record did not come from a report-bearing load passes `None` and retains the
generic fail-closed refusal. Do not perform a second keyring read inside
`spawn_agent_child`; the error must describe the same hydration attempt that
left the key empty.

- [ ] **Step 5: Run all managed-agent native tests**

Run:

```bash
. ./bin/activate-hermit
cargo test --manifest-path desktop/src-tauri/Cargo.toml managed_agents::storage_tests
cargo test --manifest-path desktop/src-tauri/Cargo.toml managed_agents::runtime
```

Expected: PASS.

- [ ] **Step 6: Commit Task 10**

```bash
git add desktop/src-tauri/src/managed_agents/storage.rs desktop/src-tauri/src/managed_agents/storage_tests.rs desktop/src-tauri/src/managed_agents/runtime.rs desktop/src-tauri/src/managed_agents/runtime_commands.rs desktop/src-tauri/src/managed_agents/restore.rs
git commit -s -m "fix(agents): surface keyring hydration failures"
```

---

### Task 11: Add deterministic end-to-end acceptance and remove fixture assumptions

**Files:**
- Modify: `desktop/src/testing/e2eBridge.ts`
- Modify: `desktop/tests/e2e/deins-workspace.spec.ts`
- Modify: `desktop/tests/e2e/fixtures/fake-acp-agent.mjs`
- Modify: any existing workspace screenshots/assertions that still require three fixture chats

**Interfaces:**
- Tests the complete create -> start -> chat -> stream -> reopen -> promote flow.

- [ ] **Step 1: Extend the mock bridge contract**

The bridge must:

- preserve `conversation_kind` on create/update/get channel responses;
- return the creator as member 1 and attached agent as member 2;
- append sent messages to channel windows and update `last_message_at`;
- emit deterministic observer `agent_message_chunk`, `tool_call`, and terminal `tool_call_update` frames;
- emit a persisted kind 44201 terminal event;
- add a third human or agent through the existing membership command;
- clear conversation metadata on promotion update.

Use fixed IDs in tests, not random timing assertions.

- [ ] **Step 2: Make the fake ACP agent emit one tool lifecycle**

Before its assistant chunk, emit:

```js
write({
  jsonrpc: "2.0",
  method: "session/update",
  params: {
    sessionId: request.params?.sessionId,
    update: {
      sessionUpdate: "tool_call",
      toolCallId: "e2e-tool-1",
      title: "Inspect workspace",
      kind: "read",
      status: "executing",
    },
  },
});
```

Then emit matching `tool_call_update` with `status: 'completed'` and a safe result before the final message.

- [ ] **Step 3: Replace the fixture Recent Chats test with the real acceptance path**

The Playwright test must perform and assert:

1. click `workspace-agent-add`;
2. create and start an agent through the existing dialog;
3. confirm its orb is selected;
4. submit `Inspect this workspace` on Home;
5. confirm exactly one private personal channel was created;
6. confirm user text, growing assistant text, and expanded executing tool block;
7. confirm one collapsed completed tool block and no duplicate assistant row;
8. close the overlay;
9. confirm the derived title appears in Recent Chats;
10. reload the app and confirm the user message, final assistant message, and
    collapsed completed tool block restore from channel history;
11. reopen it and send a second message into the same channel ID;
12. open members and add a third identity;
13. switch to Spaces and confirm the same channel ID/history appears there;
14. confirm it no longer appears in Recent Chats.

- [ ] **Step 4: Add focused failure E2E cases**

Use existing bridge failure counters to prove:

- start failure creates no channel and preserves composer text;
- one create failure retries to exactly one channel;
- attachment failure retries without a second channel;
- send failure retries in the same channel;
- reconnect replay produces no duplicate tool/message entries.

- [ ] **Step 5: Run the focused E2E file**

Run:

```bash
cd desktop
pnpm build:e2e
pnpm exec playwright test deins-workspace.spec.ts
```

Expected: PASS.

- [ ] **Step 6: Commit Task 11**

```bash
git add desktop/src/testing/e2eBridge.ts desktop/tests/e2e/deins-workspace.spec.ts desktop/tests/e2e/fixtures/fake-acp-agent.mjs
git commit -s -m "test(workspace): cover functional agent conversations"
```

---

### Task 12: Full verification and handoff

**Files:**
- Modify only files required to fix verification failures caused by Tasks 1-11.
- Update: `desktop/src/features/agents/AGENTS.md` only if agent configuration behavior changed; otherwise record “no agent-config rules changed” in the final handoff.

- [ ] **Step 1: Confirm fixture and duplication cleanup**

Run:

```bash
rg -n "WORKSPACE_CHATS|RECENT_CHATS|buildDraftChat|Working on it — I am pulling" desktop/src desktop/tests
```

Expected: no functional workspace chat fixture references. Unrelated resource fixtures may remain.

- [ ] **Step 2: Run formatting and static checks**

Run:

```bash
. ./bin/activate-hermit
cargo fmt --all --check
cd desktop
pnpm check
pnpm typecheck
```

Expected: PASS with no auto-fix required. If formatting is needed, run the repository formatter, inspect the exact diff, and do not absorb unrelated working-tree changes.

- [ ] **Step 3: Run all unit suites**

Run from repository root:

```bash
. ./bin/activate-hermit
cargo test -p buzz-core
cargo test -p buzz-sdk
cargo test -p buzz-acp
cargo test -p buzz-db --lib
cargo test -p buzz-relay --lib
cd desktop
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

Expected: all tests PASS.

- [ ] **Step 4: Run the focused E2E acceptance again**

Run:

```bash
cd desktop
pnpm build:e2e
pnpm exec playwright test deins-workspace.spec.ts
```

Expected: PASS.

- [ ] **Step 5: Run the repository quality gate**

Run from repository root:

```bash
. ./bin/activate-hermit
just ci
```

Expected: PASS. If infrastructure-only integration tests are unavailable, record the exact skipped command and error; do not describe the feature as fully verified.

- [ ] **Step 6: Inspect final scope and commits**

Run:

```bash
git status --short
git log --oneline --decorate -15
git diff origin/main...HEAD --stat
```

Expected: only intentional feature files plus pre-existing unrelated user changes; every new task commit has a `Signed-off-by` trailer.

- [ ] **Step 7: Commit any verification-only fixes**

If and only if Task 12 required fixes:

```bash
git diff --name-only
git diff --check
```

After inspecting the two commands above, stage each verification fix using its
literal file path in a separate `git add` command. Never use `git add .` or
`git add -A`; do not stage pre-existing unrelated hunks. Then run:

```bash
git diff --cached --check
git diff --cached --name-only
git commit -s -m "fix(workspace): close agent conversation regressions"
```

Do not create an empty commit.

## Completion Checklist

- [ ] Creating and starting a new agent selects it without leaving the dashboard.
- [ ] First submit starts the agent if needed, creates one private personal channel, attaches the agent, and sends once.
- [ ] Further sends reuse the same channel.
- [ ] Live assistant tokens grow in place.
- [ ] Tool calls show executing, completed, and failed states inline.
- [ ] Completed tool summaries restore after restart without local observer archive.
- [ ] Recent Chats is real, global across dashboard origin, correctly sorted, and routable.
- [ ] Personal chats do not appear under normal Channels or DMs.
- [ ] Adding any third human or agent promotes the same channel to Spaces without data loss.
- [ ] A promoted chat never appears simultaneously in Recent Chats and Spaces.
- [ ] Keyring start failures surface the underlying non-secret error.
- [ ] Fixture fallback strings and arrays are gone from functional paths.
- [ ] Focused tests, full Desktop tests, Rust tests, E2E acceptance, and `just ci` pass.
