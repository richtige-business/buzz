# Handoff: make dashboard agent chats functional

**Date:** 2026-08-01
**For:** next session picking this up fresh
**Scope:** replace the dashboard's fixture conversation with a real one — an
actual managed agent, in an actual channel, sending and receiving real
messages. No new UI. No cursor-orb overlay work (that is a separate, later,
already-spec'd project — see
`cortex/docs/superpowers/specs/2026-08-01-cursor-orb-design.md` and
`cortex/brains/products-brain/agent-workspace-brain/projects/cursor-orb-overlay.md`
in the umbrella repo — do not conflate the two).

## The one-sentence problem

Typing into the Home or Spaces dashboard composer opens a chat panel that
*looks* real but talks to nothing: every reply is the hardcoded string
`"Working on it — I am pulling the context together and will delegate what
the specialists should pick up."`

## Where the fixture lives

- [`desktop/src/features/workspace/model/WorkspaceShellContext.tsx`](../../desktop/src/features/workspace/model/WorkspaceShellContext.tsx) —
  `pendingChat: { id, prompts }`, `startChat`, `sendChatPrompt`, `endChat`.
  Pure client state. No relay call anywhere in this file.
- [`desktop/src/features/workspace/model/workspaceChats.ts`](../../desktop/src/features/workspace/model/workspaceChats.ts) —
  `buildDraftChat(id, prompts)` turns every prompt into a canned agent reply
  (line ~180). `WORKSPACE_CHATS` is a separate static fixture array read by
  the `/chats/$chatId` route — **not** the same data as `pendingChat**;
  a dashboard-started conversation is not in that array and is not routable
  (see the doc comment in `app/routes/chats.$chatId.tsx`).
- [`desktop/src/features/workspace/ui/dashboard/WorkspaceDashboardLayout.tsx`](../../desktop/src/features/workspace/ui/dashboard/WorkspaceDashboardLayout.tsx) —
  `WorkspaceDashboardChat` renders `buildDraftChat(...)` into
  `AgentTerminalChat`. This is the render path to retarget.
- [`desktop/src/features/workspace/ui/chat/AgentTerminalChat.tsx`](../../desktop/src/features/workspace/ui/chat/AgentTerminalChat.tsx) —
  renders `chat.turns` as static array items. No subscription, no streaming,
  no loading state — because there has never been anything to load.

## The real pattern already in the app — mirror this, don't invent a new one

Buzz already does real agent conversation, just not from the dashboard. The
working primitives:

- [`desktop/src/features/messages/hooks.ts`](../../desktop/src/features/messages/hooks.ts) —
  `useSendMessageMutation` (line 400), `useChannelMessagesQuery` (line 229),
  `useChannelSubscription` (line 255). This is how every normal channel sends
  a message and receives the live reply stream. The dashboard chat should end
  up calling the same mutation into a real channel, not inventing a second
  send path.
- [`desktop/src/features/agents/channelAgents.ts`](../../desktop/src/features/agents/channelAgents.ts) —
  `attachManagedAgentToChannel` (line 107), `provisionChannelManagedAgent`
  (line 255), `createChannelManagedAgents` (line 409). These are the
  functions that put a managed agent into a channel so it actually replies.
- Thinking/reasoning stream, if you get that far: `KIND_AGENT_OBSERVER_FRAME`
  = `24200` in `crates/buzz-core/src/kind.rs`. The desktop already ingests
  these via `useAgentObserverIngestion` — this needs no new relay
  infrastructure, only a UI surface for it in `AgentTerminalChat`. Note it is
  **ephemeral** (never stored by the relay) — only visible with local archive
  on, and only for the duration of the conversation.

## The shape of the fix (not a full plan — the next session should write one)

1. `startChat`/`sendChatPrompt` in `WorkspaceShellContext.tsx` need to become
   async and actually: find-or-create a channel for this conversation,
   `attachManagedAgentToChannel` for the active agent if not already a
   member, then `useSendMessageMutation` the prompt into it. `pendingChat`
   should probably carry a real `channelId` instead of (or alongside) the
   `prompts` array it accumulates today.
2. `WorkspaceDashboardChat` / `AgentTerminalChat` need to render the real
   channel's message stream (`useChannelMessagesQuery` +
   `useChannelSubscription`) instead of `buildDraftChat(...).turns`. This is
   the bulk of the actual UI work — turn-taking, tool-call blocks, and the
   scroll behavior all currently assume a static array and will need to
   handle a live one.
3. Decide what happens to `endChat()` — does leaving the dashboard panel
   leave the channel behind (so "Im großen Chat weiter" / routing to
   `/chats/$chatId` becomes possible later), or does it tear the channel
   down? This decision determines whether the Deferred item below resolves
   itself for free or stays deferred.
4. **Deferred, not in scope for this handoff:** the "Recent chats" dashboard
   list still reads the static `WORKSPACE_CHATS` fixture, unrelated to
   whatever channel gets created here. Making a dashboard-started
   conversation show up there is a separate, later piece of work — don't try
   to fix it as a side effect of this one.

## What already works and must not be re-broken

Landed this session, in the working tree, **uncommitted** — verify before
building on top, and commit them (or fold into your own commit) before this
gets any bigger:

- `useWorkspaceAgents.ts` now reads through `useManagedAgentsQuery()`
  (live-polling, invalidated by every start/stop) instead of a one-shot
  `listManagedAgents()` call, and scopes by `activeCommunity.relayUrl` (the
  `ws://` community relay) instead of `useRelayOrigin()` (the unrelated
  `http://` media-proxy origin — the two can never match, which is why the
  agent bar showed nothing despite agents running). Both were real bugs, not
  hypothetical.
- The dashboard chat panel's width now matches the composer's `max-w-2xl`
  exactly (was `max-w-4xl`, visibly wider than the composer sitting below
  it), and there's a working expand/collapse toggle (`isChatExpanded` in
  `WorkspaceShellContext`) driven from a header button in `AgentTerminalChat`
  that widens the panel *and* the composer together — they read a shared
  value rather than independent hardcoded widths, which is the bug class to
  avoid reintroducing if either one grows a new width variant.
- Full `pnpm test` suite passed (3941/3941) and `tsc --noEmit` is clean as of
  this handoff.

Touched files this session (all uncommitted):
```
desktop/src/features/workspace/model/WorkspaceShellContext.tsx
desktop/src/features/workspace/model/useWorkspaceAgents.ts
desktop/src/features/workspace/ui/chat/AgentTerminalChat.tsx
desktop/src/features/workspace/ui/dashboard/HomeDashboard.tsx
desktop/src/features/workspace/ui/dashboard/SpacesDashboard.tsx
desktop/src/features/workspace/ui/dashboard/WorkspaceComposer.tsx
desktop/src/features/workspace/ui/dashboard/WorkspaceDashboardLayout.tsx
```

Note: `HomeDashboard.tsx` and `SpacesDashboard.tsx` also picked up an
unrelated widget-picker feature (checkbox-style "Add widget" menu,
`WorkspaceWidgetOption` type in `WorkspaceDashboardLayout.tsx`) from a
concurrent session while this one was in progress. That work is someone
else's and is unrelated to chat functionality — don't revert it, don't
attribute bugs in it to this handoff.

## Open, unresolved: agent-start keyring failure

The user hit this live: `agent <pubkey> has no private key available — the
OS keyring may be unreachable. Refusing to start without an identity; retry
once the keyring is reachable.` — from `spawn_key_refusal` in
`desktop/src-tauri/src/managed_agents/storage.rs:199`.

What's confirmed:
- The macOS Keychain entry for `buzz-desktop-dev` / account `secrets` exists,
  is singular (no duplicates), and is readable by the `security` CLI.
- After a clean restart, the app's **own identity** key loads from the
  keyring successfully at boot (`persisted identity pubkey ...` logs fine) —
  so the keyring is not categorically broken.
- No repeat of the error was observed after the clean restart, but it was
  also not deliberately re-triggered by starting an agent — **this needs
  actual reproduction**, not just absence of the log line.

Leading theory, unconfirmed: a cross-process Keychain race from multiple
`buzz-desktop` processes existing briefly during the rapid stop/restart cycle
earlier in this session (a previously-fixed bug class — see
`fix: close cross-process keychain race`, PR #1409 in CHANGELOG.md — which
may not cover every recurrence of the pattern). If it reproduces cleanly on a
single stable instance, that theory is wrong and the real cause is still
open. `hydrate_keys_with` in `storage.rs` (~line 292) `eprintln!`s the raw
underlying `keyring::Error` on a load failure (`"key unavailable — keyring
read failed ({e})"`) — that message, not the generic refusal string, is what
actually pins the cause. Capture it from a live `just dev` log on the next
reproduction.

## Suggested first steps for the next session

1. Reproduce the keyring failure on a single stable `just dev` instance and
   capture the underlying error string — this may turn out to gate
   everything else (an agent that can't start can't chat, no matter how good
   the wiring is).
2. Commit or otherwise settle the seven uncommitted files above so this
   session's fixes aren't sitting exposed to accidental loss.
3. Write a real implementation plan (via the `writing-plans` skill, per this
   repo's convention) for the `pendingChat` → real channel wiring described
   above, scoped to Home + Spaces dashboards only. Get it reviewed before
   implementing — this touches the send path shared with every other
   channel, so it is worth getting right.
