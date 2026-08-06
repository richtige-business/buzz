# Spaces Council Channel Design

**Date:** 2026-08-01
**Status:** Approved
**Scope:** Council classification, configuration, execution, Canvas and Chat
surfaces, Spaces navigation, persistence, failure handling, and verification

## Goal

Integrate the standalone `richtige-business/llm-council` product concept into
the Deins workspace as a native Spaces conversation type. A Council is a
specialized private Buzz channel in which managed agents provide independent
opinions, anonymously review one another, and produce a final synthesis through
one designated Eldest.

The spatial Council experience from `llm-council` becomes the Council's Canvas.
A pure Chat surface renders the same run as a linear Buzz conversation. Both
surfaces use one relay-backed event history and one execution runtime.

## Confirmed product decisions

- A Council is implemented as a specialized private stream channel.
- Councils appear in their own section under Spaces and do not also appear in
  the normal Channels section.
- A Council opens in Canvas mode by default every time it is opened.
- Chat remains available through the conversation-local Chat/Canvas switch.
- Only managed agents occupy Council seats.
- The human creator remains the channel owner and Council moderator but never
  occupies a Council seat.
- The first version supports exactly one deliberation policy:
  `deliberate-review-synthesize-v1`.
- That policy has three stages: independent opinions, anonymized peer review,
  and final synthesis by the Eldest.
- Buzz, its relay, and its managed-agent runtime are the only authoritative
  persistence and execution systems. The standalone app's Prisma database,
  Next.js API routes, and Zustand stores are not carried into Deins.

## Chosen architecture

Use a private Buzz `stream` channel with explicit, durable Council metadata.
This reuses channel identity, membership, permissions, signed messages,
subscriptions, search, caching, attachments, and auditability without adding a
parallel communication system.

This is preferred over adding `council` to the canonical `channel_type` enum.
Adding an enum variant would require coordinated changes across PostgreSQL,
`buzz-core`, the relay, CLI, desktop types, sorting, creation flows, external
interop, and tests while providing no capability that explicit conversation
metadata cannot provide.

It is also preferred over embedding the standalone Next.js app. Embedding would
preserve a second state model, database, authentication boundary, and execution
path, causing Council Chat and Canvas to drift from Buzz conversations.

## Product model

### Council channel

A Council channel is a private stream channel whose canonical channel
projection carries `conversationKind: "council"`. Classification must never be
inferred from its name, description, purpose, member count, or another sentinel.

The channel ID is the Council ID for navigation and conversation history. The
Council configuration and individual runs have their own stable identifiers
within that channel.

The human owner and assigned agents are normal channel members for transport
and authorization. Council participation is narrower than membership: only an
agent explicitly assigned to a Council seat may contribute as a deliberating
member. A human may observe, submit questions, stop execution, change future
configuration, and make the ultimate product decision, but cannot be assigned
to a seat.

### Council configuration

Each Council has one replaceable, channel-scoped configuration containing:

- a stable configuration ID and revision;
- display name and description;
- policy ID `deliberate-review-synthesize-v1`;
- one Eldest seat;
- at least two additional agent seats;
- each seat's stable ID, managed-agent ID, display role, and role prompt; and
- creator and update timestamps.

Model and runtime selection remain properties of the managed agent rather than
being copied into an independent Council credential or provider system. A
configuration update affects future runs only. Every run stores an immutable
configuration snapshot so history remains interpretable after seats change.

### Council run

A run is one deliberation over one user question. It has a stable `runId`, the
configuration snapshot, timestamps, current stage, terminal status, and links
to all stage outputs.

The only supported stage sequence is:

```text
requested
  -> first-opinions
  -> review
  -> final-synthesis
  -> completed | partial | failed | cancelled
```

Follow-up questions start new runs in the same Council channel. They do not
overwrite or append hidden state to the preceding run.

## Navigation and classification

Spaces renders a real, relay-derived Councils section above Channels and Direct
Messages. It replaces the current Council fixture entries.

A channel qualifies for Councils when its durable canonical projection has
`conversationKind: "council"`. The same channel is excluded from the regular
Channels section to prevent duplicate navigation. Its private visibility does
not remove it from Councils for authorized members.

Council navigation uses the real channel ID and the existing channel route
infrastructure. The route resolves the conversation kind before selecting its
presentation. Opening or reopening a Council always initializes its local view
mode to Canvas. Switching to Chat is session-local and does not change the next
open default.

The connected-app bar remains available because both Council Canvas and Chat
are conversation surfaces. Browser, Studio, Terminal, and other connected apps
continue to open as sibling work surfaces instead of overlays.

## Event model

All Council records are signed Buzz/Nostr events scoped to the channel through
its `h` tag. Exact kind integers are assigned centrally in `buzz-core`; the
semantic records are:

### Council configuration event

A parameterized replaceable event stores the current Council configuration.
Only the channel owner or an authorized admin may publish a valid replacement.
Relay validation enforces agent-only seats, exactly one Eldest, unique seat and
agent assignments, supported policy, and minimum seat count.

### Run request and status events

A run request identifies the Council configuration revision, contains or
references the normal user prompt event, and assigns a stable `runId`. Durable
status events record stage transitions, retry state, cancellation, partial
completion, and terminal errors.

Starting a run is idempotent by `runId`. Replaying an accepted request cannot
start a second execution.

### Agent contribution events

Opinions, reviews, and final synthesis are normal channel-visible text outputs
with additional tags for:

- `runId`;
- configuration revision;
- seat ID;
- stage;
- relationship to the prompt; and
- whether the contribution is the final synthesis.

Each contribution is signed by the managed agent identity assigned to that
seat. Relay validation rejects outputs from unassigned identities and rejects
a final-synthesis marker unless the author occupies the snapshotted Eldest
seat.

Reviews are durable and visible to authorized channel members, but the normal
Chat presentation collapses them by default. They are inputs to the Eldest and
remain available for audit and inspection.

The final synthesis is a normal Eldest message with an explicit final marker.
It therefore participates in standard history, search, reply, attachment, and
notification behavior without requiring a second result store.

## Runtime architecture

Council orchestration runs outside the desktop client. Closing a window,
opening the same Council on two devices, or losing the local UI connection must
not cancel or duplicate an accepted run.

A focused `CouncilRunCoordinator` belongs in the existing managed-agent or
workflow runtime. The relay remains responsible for authentication,
authorization, event validation, persistence, and realtime fan-out; it does not
call models.

The coordinator performs this flow:

1. Receive an accepted run request.
2. Acquire a lease keyed by `runId`.
3. Resolve and validate the snapshotted managed agents.
4. Publish the `first-opinions` stage.
5. Ask non-Eldest seats for independent opinions in parallel with bounded
   concurrency.
6. Publish completed opinion contributions.
7. Verify that at least two opinions succeeded.
8. Publish the `review` stage.
9. Provide each reviewing agent with anonymized opinions from the other seats
   and execute reviews in parallel with bounded concurrency.
10. Publish the `final-synthesis` stage.
11. Provide the Eldest with the original prompt, successful opinions, review
    outputs, and explicit partial-state information.
12. Stream and publish the final Eldest contribution.
13. Publish the terminal run status and release the lease.

The coordinator reconstructs progress from durable events. After a restart it
continues the incomplete stage and does not repeat a contribution whose stable
stage/seat identity already exists.

## Shared UI projection

Canvas and Chat consume one `CouncilRunTimeline` projection derived from
configuration, run status, normal messages, and contribution tags. Neither
surface owns a separate authoritative Council store.

The projection exposes:

- Council identity and snapshotted seats;
- active and terminal run state;
- per-seat status;
- streamed and completed contributions;
- review visibility state;
- final synthesis; and
- actionable errors.

Realtime events update this projection in place. Live partial content
reconciles with the final persisted message by stable run, stage, seat, and
message identifiers rather than producing duplicates.

## Canvas experience

Canvas is the default Council presentation. It ports the spatial strengths of
`llm-council` while adopting Buzz components, tokens, and the canonical Deins
Galaxy Orb.

The primary composition contains:

- an elevated, centered Eldest;
- the remaining seats arranged in an arc;
- the Council name and current stage in the header;
- a floating Council composer at the bottom;
- orb states for idle, thinking, speaking, reviewing, done, and error;
- speech bubbles and contribution panels anchored to seats;
- a seat detail panel containing that agent's opinions and reviews; and
- automatic focus on the final Eldest synthesis when a run completes.

Empty seats are shown only while editing configuration. The normal run view
contains only configured seats. Geometry and useful interaction algorithms may
be ported from the standalone repository, but standalone theme plumbing,
provider state, persistence, and routing are not reused.

Colours, typography, borders, radii, shadows, and controls use Buzz theme
tokens. Agent visuals use the existing managed-agent tone and canonical Galaxy
Orb rather than recreating the standalone orb implementation.

On constrained widths, the spatial scene remains usable instead of shrinking
into a miniature. Seat details become a bottom drawer, the composer remains
reachable, and critical run controls retain accessible targets.

## Pure Chat experience

Chat renders the same Council channel and timeline as a focused linear
conversation:

- the user question is a normal user message;
- one progress block shows the three Council stages;
- independent opinions appear as a grouped, expandable section;
- reviews are collapsed by default but individually inspectable;
- the final Eldest synthesis is visually prominent in the main flow;
- Markdown, attachments, search, replies, and connected apps reuse Buzz
  behavior; and
- a follow-up submission starts a new run in the same Council.

Chat is a product surface, not raw execution output. Model calls, prompts,
provider payloads, and internal orchestration traces are not dumped into the
message stream.

## Component boundaries

The implementation should keep these responsibilities isolated:

- `CouncilChannelClassifier` derives exclusive Spaces navigation sections.
- `CouncilConfig` reads, validates, and edits Council seats and policy.
- `CouncilRunCoordinator` owns the durable three-stage state machine.
- `CouncilRunTimeline` projects relay events for both presentations.
- `CouncilCanvas` owns spatial layout and Canvas interaction only.
- `CouncilChat` owns linear conversation presentation only.
- `CouncilComposer` starts and stops runs against one channel.
- `CouncilSeatEditor` assigns managed agents and roles.
- `CouncilSidebarSection` lists live Council channels and unread state.

Shared channel transport, membership, message mutations, subscriptions, and
agent management remain in their existing features. Council components call
those interfaces rather than duplicating them.

## Failure handling

A runnable Council requires exactly one Eldest and at least two additional
available managed agents.

- Each failed agent completion is retried once automatically.
- The opinion stage requires at least two successful independent opinions. If
  fewer succeed, the run fails before review.
- Failed individual reviews mark the run partial but do not block synthesis
  when sufficient opinions exist.
- An Eldest failure leaves the run at `final-synthesis`. Retrying synthesis
  reuses the existing opinions and reviews instead of rerunning earlier stages.
- Stopping a run cancels outstanding agent calls and publishes `cancelled`.
  Already signed contributions remain in history.
- A coordinator restart resumes from durable stage and contribution records.
- Missing, deleted, stopped, or unauthorized seat agents fail preflight with a
  seat-specific error before a run begins.
- Relay connectivity, permission failures, managed-agent failures, and model
  failures are presented as distinct error classes.
- Configuration edits during a run cannot mutate its snapshot or alter who may
  publish contributions for that run.

## Security and privacy

The existing private-channel ACL protects Council configuration and outputs.
Council-specific relay validation adds seat and stage authorization; client
checks are usability aids and not security boundaries.

Persisted Council events must contain display-safe deliberation content and
normalized error information only. They must not persist provider credentials,
private keys, unrestricted environment data, raw authentication headers, or
unredacted runtime payloads.

Anonymized review inputs replace seat and agent identity with stable
run-local aliases before being sent to reviewers. The mapping may remain in the
coordinator's run state for audit but is not disclosed in the review prompt.

## Testing strategy

### Unit tests

Cover Council classification, exclusive sidebar placement, configuration
validation, agent-only seats, single-Eldest enforcement, minimum seat count,
run-stage transitions, quorum, retry behavior, anonymization, configuration
snapshots, and event-to-timeline projection.

### Relay and event tests

Verify `h`-tag channel scoping, replaceable configuration semantics, owner/admin
configuration permissions, seat-author contribution permissions, Eldest-only
final synthesis, private-channel access, idempotent run requests, and rejection
of malformed or sensitive payloads.

### Runtime tests

Exercise the full opinions-to-review-to-synthesis flow, bounded parallelism,
partial reviews, opinion quorum failure, Eldest-only retry, cancellation,
lease contention, coordinator restart, and resume without duplicate outputs.

### Component tests

Verify that Canvas and Chat render the same run projection, switching modes does
not lose live state, reviews default to collapsed in Chat, seat panels show the
correct contributions, completion focuses the Eldest result, and reopening a
Council defaults to Canvas.

### Desktop end-to-end test

The acceptance path is:

1. Create a Council from Spaces.
2. Assign one Eldest and at least two managed-agent seats.
3. Confirm the Council appears only under Councils.
4. Open it and confirm Canvas is the default.
5. Submit a question and observe independent opinion activity.
6. Observe review and final-synthesis phase transitions.
7. Inspect one seat's opinion and review.
8. Switch to Chat and confirm the same run and final synthesis.
9. Submit a follow-up and confirm a new run in the same channel.
10. Restart the app and confirm durable history and Canvas default.
11. Exercise stop, partial review, Eldest retry, and unavailable-agent errors.

Visual verification compares the Council Canvas against the checked-out
`llm-council` reference at the same viewport while also checking that the
result uses Buzz tokens, the canonical Galaxy Orb, and existing workspace
chrome.

## Out of scope

- Human Council seats.
- Majority, consensus, advisory, or user-defined deliberation policies.
- Adding `council` to the canonical database channel-type enum.
- Reusing the standalone Prisma database, Zustand persistence, Next.js API
  routes, provider credentials, or independent authentication.
- Cross-Council deliberation or nested Councils.
- Automatic policy selection based on the prompt.
- Public Councils.

## Success criteria

The feature is complete when an authorized user can create a private Council in
Spaces, assign only managed agents to one Eldest and at least two other seats,
run the fixed three-stage deliberation through the Buzz runtime, watch it live
in the ported spatial Canvas, inspect the same durable run in pure Chat, recover
or retry defined failures without duplicate execution, restart the app without
losing history, and reopen the Council in Canvas by default.
