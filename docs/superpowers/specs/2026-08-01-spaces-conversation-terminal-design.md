# Spaces conversation: the terminal window, and agent work in the flow

Status: approved 2026-08-01
Branch: `feat/deins-workspace-shell`

## Why

Two problems, one surface.

The Chat/Canvas switch renders twice in every Buzz channel and DM. Commit
`87da159d` moved the switch onto the workspace surface bar and left the original
instance in Buzz's own chat header; both are mounted at once.

And the Spaces conversation still looks like Buzz — a team chat where an agent's
message is indistinguishable from a person's. The agent's actual work (tool
calls, file edits, shell commands) is rendered today, but in a side panel that
nobody opens. The conversation therefore reads as if agents were humans typing
normal replies, which is the opposite of what a human/agent workspace should
show.

## Decisions

| Question | Decision |
|---|---|
| Two headers (Buzz's channel header vs. the window header) | One header. The channel header's content moves into the window header. |
| Who gets a bubble in a room with N participants | Own messages bubbled right; everyone else unboxed left. |
| Human vs. agent | Distinguished by content, not by frame — tool calls, file paths, diffs. Humans de facto never have them. |
| Agent work in the flow | Live: expanded and following the scroll. Turn finished: collapsed to a result row, re-expandable. |
| Duplicate toggle | The `ChatHeader` instance is removed; the surface bar keeps it. |
| Scope | Stream + threads. Forum, members sidebar and management panels are untouched. |

## Constraint: the work is owner-scoped and ephemeral

`KIND_AGENT_OBSERVER_FRAME` (24200) is an ephemeral kind — relays never store it
— and its content is NIP-44 encrypted to the agent's owner.

Consequences, accepted as-is for this change:

- You see your own agents' work. Another member of the same channel decrypts
  nothing and sees no work rows at all.
- After the turn the frames are gone except from the local archive
  (`useLoadArchivedObserverEvents`), which is per-client.

This is a deliberate product position (user-centric: an agent's work is its
owner's view), not a defect. Changing it would mean a stored, channel-readable
event kind, which is a separate piece of work.

## Design

### 1. Frame swapped, body shared

`MessageRow.tsx` (872 lines) and `ChannelPane.tsx` (987 lines) are not forked.
A message is a frame (avatar, alignment, bubble or none) plus a body (markdown,
attachments, reactions, action bar, mentions). Only the frame differs between
the two designs; the body is identical.

`MessageRow` splits into:

- the existing logic, which picks a frame,
- `MessageBody` — everything inside, shared verbatim,
- `MessageFrameBuzz` — today's row,
- `MessageFrameTerminal` — own message bubbled right, others unboxed left with
  a name label and identity dot.

This is the only place Buzz's own code is restructured, and it leaves the file
smaller rather than larger.

### 2. The window

`WorkspaceConversationSurface` renders the terminal design's window card. Its
header carries:

- left — channel icon, title, status badge (from the existing
  `ChannelScreenHeader` inputs),
- right — `ChannelMembersBar`, then Browser / Studio / Terminal / Settings.

`ChatHeader` is no longer mounted in Spaces.

The composer floats **over** the conversation, using Buzz's real
`MessageComposer` — not the dashboard's fixture `WorkspaceComposer`. Drafts,
attachments, mentions and auto-send keep working; only the chrome is new.

> **Revised 2026-08-10.** This section first specified a *card* window with the
> composer detached *below* it. Both are reversed:
>
> - the conversation is flat on the workspace background — no border, no
>   shadow, no rounded card. A card inside Buzz's own chrome read as a second
>   frame around content that was already framed;
> - the bar rides over the conversation, capped at `max-w-2xl` and centred, so
>   it matches the dashboard composer's proportions.
>
> The composer component itself is unchanged — still `MessageComposer`, so
> drafts, attachments and mentions survive. Only its position and width move.
> Shared values live in `features/workspace/ui/conversationFrame.ts`.

### 3. Agent work in the flow

The observer transcript moves from the side panel into the timeline.
`useObserverEvents` is already channel-scoped and the render classes in
`features/agents/ui/activityRenderClasses/` already implement the twelve classes
from `VISION_ACTIVITY.md`.

A new `AgentTurnActivity` is keyed by `turnId` and attached to the agent message
of the same turn, so work and answer are one visual unit rather than two entries.

- Turn running → expanded, follows the scroll.
- Turn finished → collapsed to a result row
  (`⚒ 14 steps · runtime.rs +12/−3 · 1m 12s`), click to expand.
- Turn with no message text → still rendered. `VISION_ACTIVITY.md`: never go
  dark.

`AgentSessionThreadPanel` is untouched and remains the deep view with the raw
rail.

### 4. Threads

`MessageThreadPanel` and `FocusThreadDrawer` use the same frame and open as a
sibling column beside the window, reusing the mechanism the app panel already
uses. Forum, members sidebar and management panel keep their current appearance.

### 5. Shared window frame

After this change the window exists twice: fixture-driven in `AgentTerminalChat`
and real in the channel. The frame (window card, window header, detached
composer slot) is extracted into shared components that both consume, so a
design change is made once.

## Out of scope

Forum mode, the Home dashboard, the personal agent chat's own behaviour, and
making agent work visible to other channel members.

## Verification

- e2e regression: a channel contains exactly one `conversation-mode-toggle`.
- Existing e2e test ids keep working; `deins-workspace.spec.ts` and
  `channels.spec.ts` extended rather than replaced.
- Screenshots via the e2e harness (it mocks the Tauri bridge); the app cannot be
  driven in a plain browser because the Tauri IPC is absent.
