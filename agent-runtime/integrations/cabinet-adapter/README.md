# Cabinet adapter — FROZEN, ABANDONED TARGET

**Status: not used by any current integration.** The Cabinet integration
target this package was built for was abandoned on 2026-08-10 in favor of
embedding the core directly into Buzz via
`scripts/dein-agent-buzz-launcher.sh` + ACP (see `docs/BUZZ.md`). This
package is kept as a **reference implementation**, not live code:

- No runtime in this repo imports it (`rg cabinet-adapter` outside this
  directory returns zero hits).
- It is not part of any build or CI path.
- It is unmaintained and unversioned against Cabinet's actual interfaces —
  do not assume it still matches whatever Cabinet's `AgentExecutionAdapter`
  contract looks like today.

## Why it's kept instead of deleted

What this package actually encodes is **not Cabinet-specific**. The
valuable parts describe the dein agent core's own stdio JSON-RPC embedding
surface — knowledge that cost a full implementation task and a real,
verified integration run (`npm run integration`, exit 0, against the real
core and a real model, including a second turn resuming a native session in
a *separate process*, independently verified) to establish:

- `src/gateway-client.ts` — spawning the core and driving `tui_gateway`'s
  newline-delimited JSON-RPC over stdio.
- `src/ndjson-framer.ts` — partial-line framing plus a 16 MiB overflow cap.
- `src/session-codec.ts` — the dual `session_id` / `stored_session_id`
  resume semantics, cross-checked against
  `tui_gateway/methods_session.py:130-131,2931-2932`.
- `src/error-classification.ts` — mapping the core's error surface to a
  small taxonomy a host application can act on.

Only `src/types.ts` and the outer shape of `src/adapter.ts` are
Cabinet-shaped. If this fork's runtime is ever embedded into another Node
host, this is the starting reference, not something to rebuild from
scratch.

## Must-fix-before-revival

Do **not** wire this package into any live integration without first
fixing these — both were correct premises when written and are false now:

1. **`src/config.ts:97`** (`resolveRuntimeConfig`) still honours an ambient
   `process.env.DEIN_AGENT_HOME`, justified in its own comment as "our own
   fork's env var, safe to honor because nothing upstream sets it." That
   premise is now false: `scripts/dein-agent-buzz-launcher.sh` itself sets
   `DEIN_AGENT_HOME` (deliberately, for its own child process — but nothing
   stops it from also being ambient in a process tree this package might
   run inside). This is structurally identical to the
   `DEIN_AGENT_BUZZ_HOME` ambient-fallback defect that was ruled Critical
   in the Buzz launcher (fix-round-1, `task-4-review.md`). Fix it the same
   way the launcher was fixed: never trust an ambient env var for something
   this security-sensitive; require the home explicitly (via
   `adapterConfig.homeDir` or an equivalent explicit-only mechanism) or
   derive it deterministically, never read it back out of `process.env`
   under a name anything else in the process tree could set.
2. **`ConversationErrorClassification` duplication** (`src/types.ts:148-152`,
   parked in the Phase 1 ledger) — resolve or re-verify against whatever
   the revived integration target's actual types look like.

## Running its own tests (unaffected by the freeze)

The unit test suite is self-contained and does not require the freeze
conditions above to be fixed first — it tests this package's own logic
against fixtures, not a real Cabinet install:

```bash
cd integrations/cabinet-adapter
npm ci
npm test
```

This is **not** wired into any CI pipeline in this repo. Run it manually if
you touch this directory; do not assume a green CI run covers it.
