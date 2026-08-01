# Functional Agent Conversations Design

**Date:** 2026-08-01
**Status:** Approved
**Scope:** Desktop workspace agent creation, personal dashboard conversations,
live agent activity, Recent Chats, and promotion to team channels

## Goal

Make the workspace's agent experience functional end to end: a user can create
and start a managed agent, select it, start a real conversation from either
dashboard, watch the answer and tool activity stream live, close and reopen the
conversation from Recent Chats, and promote it losslessly to a team channel by
adding a third member.

This replaces the workspace chat fixtures with the existing relay-backed
channel and managed-agent infrastructure. It does not introduce a second
message transport.

## Product model

### People and agents are members

Humans and managed agents are equal channel members. Product classification is
based on the membership and the channel's durable conversation metadata, not
on a separate agent-chat storage system.

### Personal agent conversation

A personal agent conversation is a private channel with exactly two members:
the current human and one managed agent. It has durable metadata identifying it
as a personal agent conversation.

In the product it:

- is called a chat, not a channel;
- appears globally under Recent Chats, regardless of whether it began on the
  Home or Spaces dashboard;
- does not also appear under Channels or Direct Messages;
- keeps its relay history when the dashboard panel is closed;
- opens at `/chats/$chatId`, where `chatId` is the real channel ID; and
- is ordered by most recent message activity.

The initial title is derived deterministically from the first user message.
Manual rename, archive, and delete controls are outside this scope.

### Team channel promotion

Adding a third member, human or agent, permanently promotes the personal chat
to a team channel. The application reclassifies the same underlying channel
instead of copying events into a new channel. This preserves the channel ID,
signed messages, tool activity, timestamps, authorship, and live state.

For the user this creates a channel in the Spaces working view. The
conversation disappears from Recent Chats and appears in the normal private
channel navigation. Promotion does not reverse automatically if membership
later falls below three.

## Chosen architecture

Use private stream channels with explicit, relay-persisted conversation
metadata. This is preferred over DMs because a user can have multiple separate
conversations with the same agent. It is preferred over a desktop-local index
because the classification must survive restarts, cache loss, and use from a
second device.

The new metadata must be part of the canonical channel event model and exposed
through the Rust-to-TypeScript channel projection. It must not be encoded as a
sentinel in the channel name, description, or purpose.

The existing primitives remain authoritative:

- channel creation and membership use the channel mutations and channel agent
  attachment functions;
- messages use `useSendMessageMutation`;
- history uses `useChannelMessagesQuery`;
- live message delivery uses `useChannelSubscription`; and
- managed agents use the existing persona, runtime, start, and attachment
  paths.

## Conversation creation flow

The first dashboard submission captures the prompt and selected agent before
performing asynchronous work. A focused conversation controller performs these
steps in order:

1. Validate that the selected managed agent can be started.
2. Start it when it is not already running or deployed.
3. Create one private stream channel marked as a personal agent conversation.
4. Attach the selected agent as the second member.
5. Send the captured prompt through the standard message mutation.
6. Set the active dashboard conversation to the real channel ID.

Subsequent submissions send directly to that same channel. The workspace shell
stores the active channel ID and setup state; it no longer stores a growing
array of prompt fixtures. Closing the panel clears only view state such as the
active connected app and expanded width.

The creation controller is resumable and idempotent. Retrying after a partial
failure continues from the last completed step and must not create duplicate
channels, attachments, or messages.

## Agent creation behavior

The existing New Agent dialog remains the single configuration and creation
surface. Successful "create and start" behavior must:

1. persist the definition through the existing persona path;
2. start a real managed-agent instance;
3. surface the actual spawn failure if starting fails;
4. refresh the managed-agent roster;
5. select the new agent in the workspace agent bar; and
6. return to a dashboard ready for the first prompt.

Creating an agent alone does not create an empty conversation channel. The
channel begins with the first submitted prompt.

## Live conversation rendering

`AgentTerminalChat` becomes a channel-backed presentation rather than a
renderer for `WorkspaceChat.turns` fixtures. Dashboard overlay and page route
must share the same conversation timeline component so their message,
streaming, tool, retry, and scrolling behavior cannot drift.

The timeline combines:

- persisted user and agent messages from the channel window;
- live channel subscription updates;
- ephemeral token and turn updates for the currently generating answer; and
- normalized tool activity keyed by stable turn and tool-call identifiers.

Partial answer text grows in place. When the final agent message arrives, it
reconciles with the partial row rather than adding a duplicate. The scroll
policy follows new output while the user remains at the bottom and preserves
the user's reading position after they scroll upward.

Tool calls render inline in conversational order. Running calls are expanded
and show a live state. Completed or failed calls collapse into compact blocks
showing the tool, status, and duration, with details available on expansion.

## Durable tool activity

Existing observer frames remain the low-latency source for token deltas,
in-progress tool updates, and active-turn state. They are ephemeral and are not
the durable history source.

On terminal tool completion or failure, the agent publishes a normalized
channel-scoped activity event. The relay stores this event through the existing
generic Nostr event path. The event contains the channel ID, stable session,
turn, and tool-call identifiers, display-safe tool identity, terminal status,
duration, and sanitized display details.

The persisted format must not contain secrets, authentication tokens, private
keys, complete environment-variable dumps, or other credential material.
Validation and redaction occur before publication; the receiving UI also
renders only the normalized allowlisted fields. Persisted and live records
reconcile by stable identifiers, so the terminal event updates the live block
without duplication.

Token deltas are never persisted. The completed assistant message remains the
durable textual record.

## Recent Chats

Recent Chats is derived from the real channel query. A channel qualifies when
it carries the personal-conversation classification and has fewer than three
members. Results are global across the Home and Spaces dashboards and sorted by
`lastMessageAt` descending with a deterministic fallback.

The fixture arrays in `workspaceChats.ts` and `workspaceResourceData.ts` are no
longer sources for functional chat navigation. Unknown chat routes render a
real not-found or unavailable state; they must not silently fall back to the
first fixture.

Clicking a recent chat resolves the channel and mounts the same live timeline
used by the dashboard. A conversation opened from Recent Chats can continue
sending messages through the standard send mutation.

## Adding members and promotion

The conversation surface provides one member-add flow for humans and agents.
Agents use the existing managed-agent attachment behavior and are started when
required. Humans use normal channel membership behavior.

Promotion follows this order:

1. Add the requested third member and wait for relay acceptance.
2. Immediately classify any channel with three or more observed members as a
   team channel in client projections, preventing navigation duplication.
3. Persist the team-channel classification in channel metadata.
4. Reconcile channel and Recent Chats queries.

If the metadata update fails after membership succeeds, the client keeps the
channel out of Recent Chats based on membership cardinality and retries the
metadata update. The conversation must never appear simultaneously in both
navigations.

## State and failure handling

The initial-send controller exposes these states:

```text
idle -> starting-agent -> creating-channel -> attaching-agent -> sending -> ready
                                                                  |
                                                                error
```

Failure behavior is stage-specific:

- Agent-start failure creates no channel and keeps the prompt available.
- Channel-creation failure keeps the prompt and retries creation.
- Attachment failure retains the hidden setup channel and retries attachment.
- Send failure opens the completed chat setup, preserves the composed content,
  and retries against the same channel.
- A connection loss retains cached history, displays reconnecting state, and
  refreshes the newest window after reconnection.

Errors are actionable and retain the underlying cause. Managed-agent keyring
failures must surface the raw `hydrate_keys_with` error captured by the native
layer rather than only the generic refusal message.

## Testing strategy

### Unit tests

Cover conversation classification, title derivation, recent ordering,
membership-based promotion, activity redaction, live/persisted activity
reconciliation, and every transition and retry edge in the creation state
machine.

### Hook and component tests

Verify that the initial prompt starts the agent, creates one channel, attaches
one agent, and sends once; subsequent prompts reuse the channel. Verify live
text growth, terminal-message reconciliation, tool state changes, scroll
behavior, reconnect behavior, and absence of duplicate activity blocks.

### Native and event tests

Verify that channel conversation metadata round-trips through creation,
queries, and updates. Verify that durable activity events are channel-scoped,
validated, stored, replayed, and unable to persist prohibited sensitive
fields.

### Desktop end-to-end test

The acceptance path is:

1. Create and start a new agent.
2. Confirm it becomes the selected workspace agent.
3. Submit a dashboard prompt.
4. Observe partial answer text and a running tool call.
5. Observe the terminal tool block and final answer without duplicates.
6. Close the dashboard conversation.
7. Find and reopen it from Recent Chats with full history.
8. Continue the conversation from the page route.
9. Add a third member, human or agent.
10. Confirm the chat leaves Recent Chats and appears in Spaces with the same
    history and channel ID.
11. Restart the app and confirm messages and terminal tool activity restore.

The suite also covers failures at agent start, channel creation, attachment,
send, metadata promotion, and subscription reconnection.

## Out of scope

- Manual rename, archive, or deletion of personal chats.
- Automatic demotion of team channels when membership drops below three.
- A separate message transport or a separate chat persistence database.
- Persisting token deltas or unrestricted raw observer payloads.
- Cursor-orb overlay work.

## Success criteria

The feature is complete when real managed agents can be created and selected,
dashboard prompts produce real relay-backed conversations with live text and
tool activity, those conversations survive closing and restart through Recent
Chats, and adding any third member promotes the same complete conversation to
the Spaces channel navigation without duplication or data loss.
