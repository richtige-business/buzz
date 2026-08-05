# Claude Code handoff: finish agent conversations through production E2E

Copy everything below the divider into Claude Code.

---

You are finishing the existing functional-agent-conversations work in the
Buzz/deins Desktop repository. Work autonomously until the feature is genuinely
production-ready. Do not stop after an analysis, plan, progress report, or a
partial test run. Do not ask Luc for approval between ordinary implementation
steps. Only stop for a genuinely unsafe/destructive action, missing external
credentials that cannot be recovered locally, or a product decision whose
answer cannot be inferred from the documents below.

## Outcome

The finished product must let a human:

1. create and start a real managed agent;
2. start a private personal conversation with that agent from Home or Spaces;
3. exchange real relay-backed messages with it;
4. see assistant token output and tool calls live while the turn is running;
5. retain the completed assistant message and a safe durable tool summary;
6. close and reopen the same conversation from Home's Recent Chats;
7. restart the Desktop app without losing the agent identity or conversation;
8. add another agent or human as an equal member; and
9. have that same channel, with the same ID and complete history, permanently
   promoted into Spaces once it has more than two members.

The task is not to redesign or reimplement this feature. Most of it already
exists. Your job is to close the remaining production-E2E and CI gaps, fix any
real defects you find, add missing regression coverage, and leave all relevant
gates green.

## Repository and exact starting point

- Repository: `/Users/lucrobuste/Desktop/Deins/runtime`
- Existing isolated worktree:
  `/Users/lucrobuste/Desktop/Deins/runtime/.claude/worktrees/functional-agent-conversations`
- Branch: `feat/functional-agent-conversations`
- Expected starting commit:
  `e2d994fd7fde59bd925015a00f48b6c171012045`
- Activate Rust tooling before Rust commands:
  `. ./bin/activate-hermit`
- All commits must use `git commit -s`.

Start with `git status --short`, `git branch --show-current`, and
`git rev-parse HEAD`. Preserve newer legitimate work if the branch has moved.
Never reset, clean, rebase away, or overwrite user/parallel-session changes.
Stage only intentional files.

Read these before changing code:

1. `AGENTS.md`
2. `CONTRIBUTING.md`
3. `docs/superpowers/specs/2026-08-01-functional-agent-conversations-design.md`
4. `docs/superpowers/plans/2026-08-01-functional-agent-conversations.md`
5. `docs/superpowers/plans/2026-08-01-agents-chats-functional-handoff.md`
6. this handoff

Use the repository's applicable Superpowers skills. Because this is an existing
implementation with known test gaps, inspect first, then use systematic
debugging and test-driven development for every defect. Use verification before
claiming completion.

## Product invariants

- A personal agent chat is a private NIP-29 stream channel with
  `conversation_kind=personal_agent` and exactly two equal members: the current
  human and one managed agent.
- The channel, relay history, existing send mutation, channel query,
  subscription, and managed-agent attachment paths are authoritative. Do not
  introduce a second chat transport or a second agent-start path.
- Home's Recent Chats is derived from real classified channels, never fixtures
  or local-only prompt arrays.
- Closing the panel only closes the view. It must not delete the channel.
- Adding any third member, agent or human, permanently promotes the same channel
  to Spaces by clearing its personal classification. Never clone or migrate the
  conversation into a new channel.
- Promotion retains messages, durable tool activity, membership, title, and
  channel ID. A promoted conversation disappears from Recent Chats and appears
  in normal Spaces/channel navigation.
- Token deltas and observer frames remain ephemeral. Completed assistant
  messages and sanitized terminal tool summaries are durable.
- Live and durable representations of one tool invocation must reconcile by
  tool-call ID and render exactly once.
- Never persist raw observer payloads, credentials, private keys, unrestricted
  environment data, or unredacted tool output.
- Humans and agents are equal channel members. Avoid UI or backend assumptions
  that only agents can be the third participant.
- No demotion from Spaces back to personal chat.

## Existing implementation: build on it

Important commits already on the branch include:

- `7567d501` — orchestrate personal chat setup
- `81631792` — resume failed personal chat setup
- `904e7d03` — remove personal chat fixtures
- `a6d9b552` — render durable agent tool activity
- `806f001b` — send from Recent Chats
- `402ae93e` — include agent tool activity in normal channel timelines
- `04e49a8a` — dedupe live and durable tool activity
- `8ed32385` — centralize conversation tool merge
- `2638b356` — select newly created agents
- `aebbebee` — preserve and surface keyring hydration failures
- `e2d994fd` — close agent conversation regressions

Primary implementation anchors:

- Personal-chat orchestration:
  `desktop/src/features/workspace/model/WorkspaceShellContext.tsx`
  and `personalChatController.ts`
- Resumable setup state:
  `personalChatSetupMachine.ts`
- Real Recent Chats:
  `personalAgentConversations.ts` and `WorkspaceSidebarNav.tsx`
- Personal-to-Spaces promotion:
  `usePersonalConversationPromotion.ts`
- Live/durable reconciliation:
  `agentConversationTimeline.ts`
- Personal terminal renderer:
  `AgentTerminalChat.tsx`
- Observer UI:
  `desktop/src/features/workspace/ui/conversation/AgentTurnActivity.tsx`
- Durable tool card:
  `desktop/src/features/messages/ui/AgentToolActivityCard.tsx`
- Shared channel timeline rendering:
  `desktop/src/features/messages/ui/MessageRow.tsx`
- Durable tool event definition and validation:
  `crates/buzz-core/src/agent_tool_activity.rs`
- ACP tool publication:
  `crates/buzz-acp/src/tool_activity.rs`
- Keyring hydration:
  `desktop/src-tauri/src/managed_agents/storage.rs`, especially
  `hydrate_keys_with`
- Deterministic browser bridge and fake ACP agent:
  `desktop/src/testing/e2eBridge.ts` and
  `desktop/tests/e2e/fixtures/fake-acp-agent.mjs`
- Main browser acceptance:
  `desktop/tests/e2e/deins-workspace.spec.ts`, tests `08` and `08b`

`AgentTerminalChat.tsx` already exposes these selectors:

- `terminal-token-stream`
- `terminal-live-tool-call`
- `terminal-durable-tool-call`

Use them in deterministic E2E assertions instead of testing implementation
details.

## Verified baseline — do not confuse it with full production E2E

At commit `e2d994fd`, the following was observed:

- `pnpm typecheck` passed.
- Desktop unit suite passed: 3,954 tests, zero failures.
- `pnpm build:e2e` passed.
- On 2026-08-05, a fresh run of
  `pnpm build:e2e && pnpm exec playwright test tests/e2e/deins-workspace.spec.ts`
  passed all 13 tests in about 2.5 minutes.
- Test `08` creates an agent, creates a classified private channel, sends a
  prompt, receives fake-ACP prose and durable tool activity, reopens it from
  Recent Chats, adds another agent, and verifies lossless promotion.
- Test `08b` verifies that setup failure retains the exact draft and retry
  reuses the existing channel rather than creating a duplicate.
- Tauri tests passed: 1,942 unit tests plus 3 audio diagnostics, zero failures,
  with 16 real-keychain/relay tests ignored by their declarations.
- Focused Rust results previously passed for `buzz-core`, `buzz-sdk`,
  `buzz-acp`, and `buzz-db --lib`.
- Workspace Rust formatting and Clippy passed during `just ci`.

These results are useful baselines, not permission to skip fresh verification.
The browser suite uses the E2E bridge and a fake ACP process. It does not prove
the complete production chain through a real OS process, real macOS Keychain,
real relay, and second client.

## Known gaps that must be closed

### 1. Deterministic live token/tool E2E coverage

The current browser acceptance asserts the completed prose and durable tool
summary, but it does not explicitly catch the intermediate live states.

Extend the deterministic fake ACP/E2E bridge only as needed so a test can pause
between turn events. Add assertions proving:

1. `terminal-token-stream` becomes visible while partial assistant output is
   arriving;
2. its text grows across at least two deltas rather than appearing only at the
   end;
3. `terminal-live-tool-call` becomes visible while the tool is running;
4. completion produces one `terminal-durable-tool-call`;
5. the matching live representation disappears or reconciles so there is never
   a duplicate;
6. close/reopen still shows the completed prose and one durable tool summary,
   but no stale live state.

Keep this deterministic and race-resistant. Prefer an explicit test-controlled
release/ack mechanism over arbitrary sleeps.

### 2. Real Desktop production smoke test

Run one stable Desktop instance with the real backend path. Before starting,
ensure no duplicate `buzz-desktop`/dev instances are racing. Do not kill
unrelated processes blindly; identify exact PIDs and commands first.

Through the real UI:

1. create a new managed agent and confirm it reaches running/ready state;
2. select it from the workspace agent bar;
3. send a prompt that causes both incremental prose and a benign terminal tool
   call, for example inspecting the current working directory;
4. visibly confirm partial tokens before completion;
5. visibly confirm the running tool call, then the sanitized durable result;
6. confirm there is only one representation after completion;
7. close the panel and reopen the conversation through Recent Chats;
8. verify the exact message and tool history;
9. restart the Desktop app cleanly and verify the same agent identity and chat
   still load;
10. send another prompt after restart and confirm the agent still responds.

Capture screenshots or an equivalent durable test artifact for the live token,
live tool, reopened history, and post-restart states. Capture relevant logs with
secrets redacted. Do not claim this smoke test passed if only the E2E bridge was
used.

### 3. Real promotion with agents and humans

Verify promotion without changing the channel ID:

- First, add a second real managed agent as the third member. Confirm the
  classification clears, routing switches to Spaces, Recent Chats drops the
  entry, and all history remains visible.
- Also exercise the human-member path. Use a second local identity/client or the
  existing supported invitation/member workflow. Confirm the human can read and
  send in the promoted channel and that membership is not treated differently
  because the participant is human.
- If a second real client genuinely cannot be provisioned locally, add the
  strongest automated integration coverage possible at the membership/event
  boundary and document the exact external prerequisite. Do not silently replace
  this requirement with another fake-agent test.

Add regression tests for any defect found.

### 4. Keychain restart and failure diagnostics

The original reported failure was:

`agent <pubkey> has no private key available — the OS keyring may be unreachable. Refusing to start without an identity; retry once the keyring is reachable.`

Confirmed earlier:

- the `buzz-desktop-dev` / `secrets` Keychain entry existed once and was readable
  via the macOS `security` CLI;
- the app's own identity loaded after a clean restart;
- the agent-start failure was not reproduced after that restart.

The branch now retains the precise `hydrate_keys_with` failure and carries it to
spawn boundaries. During the production smoke test:

- use one stable app process;
- create/start agents, stop/start them, restart the app, and retry several times;
- inspect the raw redacted log from `hydrate_keys_with` if any failure occurs;
- diagnose the root cause before changing code;
- preserve the safe refusal to start without a private key;
- never print or persist the private key itself.

If the failure does not reproduce, report exactly which sequence was exercised
and that it was not reproduced. Do not call the underlying historical issue
fixed solely because it stayed absent.

### 5. Relay/PostgreSQL integration tests

The last full `cargo test -p buzz-relay --lib` compiled successfully and ended
with 771 passed, 35 ignored, and 9 failures. The failures showed
`Sqlx(PoolTimedOut)` in media tests; two admin tests consequently returned 500
instead of their expected 404. This was caused by the PostgreSQL test
environment not running, not by the agent-conversation feature, but the final
handoff must finish the gate rather than leave it unexplained.

Start the repository's documented local Postgres/Redis services, apply
migrations, and run the relay tests in their expected environment. Do not edit
assertions to hide infrastructure failures. If failures remain with healthy
services, debug and fix their real cause.

### 6. Finish the global CI gate

The last `just ci` run passed Rust formatting and workspace Clippy, then stopped
at `desktop-check`. Five pre-existing formatter errors were reported in files
including:

- `desktop/src/features/onboarding/welcomeStarters.test.mjs`
- `desktop/src/features/workspace/model/agentTone.test.mjs`
- `desktop/src/features/workspace/ui/WorkspaceSidebarNav.tsx`
- `desktop/src/features/workspace/ui/dashboard/HomeDashboard.tsx`
- `desktop/src/features/workspace/ui/dashboard/SpacesDashboard.tsx`

There were also non-fatal lint notices in persona/brain files. Re-run the check
before editing because the tree may have moved. Resolve all actual `just ci`
blockers, including unrelated formatting, with semantics-preserving minimal
changes. Formatting parallel widget-picker code is allowed; redesigning,
reverting, or claiming that feature is not.

## Required working sequence

1. Inspect the current branch, worktree, instructions, design, plan, and relevant
   diffs.
2. Run the smallest fresh baseline tests for the agent conversation feature.
3. Add deterministic live-token and live-tool E2E coverage using TDD.
4. Run that E2E flow until it is stable across repeated runs.
5. Bring up the documented local service stack and finish relay integration
   tests.
6. Run the real Desktop smoke test, including clean restart and persistence.
7. Exercise both agent and human promotion paths.
8. Fix every in-scope defect at its root and add regression coverage.
9. Resolve remaining semantics-preserving global CI blockers.
10. Run all final gates fresh.
11. Review the full diff for accidental changes, secrets, test-only production
    hooks, unsafe code, production `unwrap`/`expect`, and duplicated transports.
12. Commit coherent changes with DCO sign-off. Leave the worktree clean.

Do not send Luc a progress-only message and stop. Continue executing after each
status update. Do not mark a test "passed" when it was skipped, ignored, mocked
at a boundary relevant to the claim, or blocked by infrastructure.

## Final verification matrix

At minimum, run these freshly from the feature worktree. Use the repository's
documented environment setup where required.

```bash
. ./bin/activate-hermit
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test -p buzz-core
cargo test -p buzz-sdk
cargo test -p buzz-acp
cargo test -p buzz-db --lib
cargo test -p buzz-relay --lib
cargo test --manifest-path desktop/src-tauri/Cargo.toml

cd desktop
pnpm typecheck
pnpm test
pnpm check
pnpm build:e2e
pnpm exec playwright test tests/e2e/deins-workspace.spec.ts
cd ..

just ci
git status --short
```

If disk space becomes tight, remove only explicit regenerable build caches such
as this worktree's `target` or `desktop/src-tauri/target` after recording their
successful results. Never delete source, user data, Keychain entries, databases,
or another worktree. `CARGO_INCREMENTAL=0 RUSTFLAGS='-C debuginfo=0'` may be used
consistently to reduce Rust build size; it does not waive any test.

## Definition of done

Do not return to Luc until all of the following are true, or a genuinely external
prerequisite is proven impossible after exhausting safe local options:

- A real managed agent can be created, started, stopped, restarted, and selected.
- A real two-member personal channel is created and used for messages.
- Live token deltas are visibly rendered and deterministically E2E-tested.
- Live tool calls are visibly rendered and deterministically E2E-tested.
- Completed messages and one sanitized durable tool summary survive close/reopen
  and app restart.
- Recent Chats is relay-backed and reopens the correct channel.
- Adding a third agent promotes the same channel losslessly into Spaces.
- Adding a human follows the same membership/promotion semantics and has usable
  read/send access.
- Keychain restart behavior is exercised; any reproduced failure has its actual
  underlying error diagnosed without leaking secrets.
- Relay tests pass with healthy PostgreSQL/Redis infrastructure.
- Desktop unit, type, lint/format, build, and E2E gates pass.
- Tauri and relevant Rust workspace tests pass.
- `just ci` exits zero.
- No fixtures such as `buildDraftChat`, canned `Working on it` replies, or a
  second chat transport have returned.
- All intentional changes are signed-off, committed, and the worktree is clean.

## Final report to Luc

Return one concise evidence-backed report containing:

- commits created;
- exact commands and pass/fail counts;
- what was tested with the real production path versus a mock boundary;
- screenshots/artifacts for live stream, tool call, restart, and promotion;
- the Keychain reproduction sequence and exact redacted result;
- confirmation that promotion retained the same channel ID and history;
- any external prerequisite that remains, with concrete evidence and the next
  exact command—not a vague statement.

Do not describe the work as complete if any Definition-of-Done item remains.

---

End of prompt.
