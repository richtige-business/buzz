# agent-runtime

This directory is the agent runtime that Buzz spawns to give people and
agents a real, tool-using AI in the workspace: `crates/buzz-acp` launches it
as a subprocess over the [Agent Client Protocol](https://agentclientprotocol.com/)
(see `agent-runtime/docs/BUZZ.md` and `agent-runtime/acp_adapter/`).

## What this is

It's a **white-label fork of [nousresearch/hermes-agent](https://github.com/nousresearch/hermes-agent)**,
rebranded to "dein agent" (`scripts/rebrand.sh`), trimmed of everything
upstream ships that Buzz never uses (upstream's own Electron/Tauri desktop
app, docs site, terminal UI, web dashboard, and CI). The MIT license this
code is under, and the attribution it requires, travel with it unmodified:

- [`LICENSE`](./LICENSE) — the unmodified upstream MIT license text.
- [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) — the notice this
  license requires, spelling out what's forked from where.
- `UPSTREAM_README*.md` — upstream's own project README(s), kept for
  reference; superseded here by this file and `docs/BUZZ.md`.

## Where the upstream project is, and how updates happen

Upstream: <https://github.com/nousresearch/hermes-agent>.

**This subdirectory does not track upstream, and nothing here auto-merges.**
The curation and rebranding work happens in a separate standalone repository,
[`richtige-business/dein-agent`](https://github.com/richtige-business/dein-agent)
(branch `dein-agent`), which still carries a `upstream` remote and the full
fork history. The workflow is:

1. Pull and merge upstream changes into `dein-agent` there, using
   `scripts/rebrand.sh` to reapply the narrow white-label patch
   (see `docs/UPSTREAM.md` in that repo for the exact procedure).
2. Re-trim anything new that duplicates what was already removed here
   (check against this directory's own history for what was cut and why).
3. Re-verify: the smoke test, the launcher isolation tests, and the
   targeted pytest suite (see "How to run this" below).
4. Re-import the result into `buzz/agent-runtime/` as a fresh squashed
   commit (`git subtree add/pull --prefix=agent-runtime <path-or-remote>
   <branch> --squash`), so this repository's `.git` never absorbs
   upstream's full commit history.

In short: updates are ported by hand and curated, not merged automatically.
That's a deliberate choice — Buzz's own architecture (agent identity, MCP
wiring, credential injection) has diverged enough from a stock hermes-agent
install that a blind merge would need review anyway.

## How to run this

Two entry points, for two different situations:

- **Standalone / local dev:** `python -m tui_gateway.entry`, driven by
  `scripts/smoke-headless.sh`. Walk-through, prerequisites, and the exact
  JSON-RPC transcript it drives are in [`docs/HEADLESS.md`](./docs/HEADLESS.md).
- **As Buzz spawns it:** `python -m acp_adapter.entry`, launched through
  `scripts/dein-agent-buzz-launcher.sh` with a hardcoded, guarded, isolated
  home (`~/.dein-agent-buzz` — never the operator's real `~/.hermes`
  install). Registration, isolation guarantees, and how to reproduce this
  path on a fresh machine are in [`docs/BUZZ.md`](./docs/BUZZ.md).

Regression checks to run after any change here:

```bash
# from agent-runtime/
bash scripts/smoke-headless.sh
.venv/bin/python -m pytest tests/test_dein_agent_buzz_launcher_isolation.py
.venv/bin/python -m pytest -q -n 2 <targeted test set — see docs/BUZZ.md and
  .superpowers/sdd/PHASE1_DURCHSTICH/ for the current list and why>
```

## What was trimmed to get here, and why

Full deletion list, evidence, and before/after numbers are recorded in the
standalone repo's
`.superpowers/sdd/PHASE1_DURCHSTICH/task-7-report.md`. Short version:
upstream's own Electron/Tauri desktop app (`apps/`), documentation site
(`website/`), terminal UI (`ui-tui/`), web dashboard (`web/`), contributor/
locale/eval/CI scaffolding for the upstream OSS project — none of it is
reachable from the paths Buzz actually uses (`acp_adapter/`, `tui_gateway/`,
the launcher, `scripts/rebrand.sh`). `tests/` was deliberately kept: it's
the regression net for the rebrand.
