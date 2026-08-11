# Running dein agent inside Buzz (ACP)

This is the integration Buzz actually uses in production — as opposed to
`docs/HEADLESS.md`, which documents the standalone `tui_gateway.entry`
JSON-RPC-over-stdio surface for other embedders. The two are related
(both boot the same core) but are different entry points:

| | `docs/HEADLESS.md` | This document |
|---|---|---|
| Entry point | `python -m tui_gateway.entry` | `python -m acp_adapter.entry` |
| Protocol | Bespoke NDJSON RPC | [Agent Client Protocol](https://agentclientprotocol.com) (`agent-client-protocol` package) |
| Launched by | `scripts/smoke-headless.sh` directly | `scripts/dein-agent-buzz-launcher.sh`, invoked by Buzz |
| Isolated home | repo-local `.dein-agent/` | `~/.dein-agent-buzz/` |

## How Buzz spawns this fork

Buzz's `AcpClient::spawn` (`crates/buzz-acp/src/acp.rs`) runs whatever
`command` a registered custom-harness config supplies, with the harness
process's own ambient environment inherited into the child. Buzz does **not**
provide per-agent HOME isolation and does nothing special with
`HERMES_HOME` or `DEIN_AGENT_HOME` — isolation from the operator's real,
live `~/.hermes` install is entirely the responsibility of
`scripts/dein-agent-buzz-launcher.sh`, which:

1. Hardcodes the isolated home as `$HOME/.dein-agent-buzz` (never read from
   any environment variable — see the script's own header comment for the
   history of why).
2. Scrubs every ambient `HERMES_*`/`DEIN_AGENT_*` environment variable
   before setting exactly the ones it intends (`DEIN_AGENT_HOME`,
   `HERMES_HOME`, `PYTHONPATH`, `HERMES_PYTHON_SRC_ROOT`,
   `HERMES_ACP_SKIP_CONFIGURED_MCP`) — see `tests/test_dein_agent_buzz_launcher_isolation.py`.
3. Refuses to start (hard exit 1) if the resolved home is, or resolves
   through symlinks into, the operator's real `~/.hermes`.
4. Execs `python -m acp_adapter.entry "$@"` from the venv at
   `<repo>/.venv/bin/python`.

## Reproducing the registration on a fresh machine

Two pieces of state make Phase 1 actually work end to end, and neither
lives in this repo (by necessity — one is OS-specific app data, the other
is a per-machine credential-free config):

1. Buzz's custom-harness registration JSON:
   `~/Library/Application Support/xyz.block.buzz.app/custom_harnesses/dein-agent.json` (macOS).
2. The isolated home's own runtime config: `~/.dein-agent-buzz/config.yaml`.

Generate both with:

```bash
bash scripts/register-buzz-harness.sh
```

This derives the harness JSON's `command` path from wherever this checkout
lives (so it self-heals if the checkout moves) and writes a starter
`config.yaml` pointing at a local Ollama endpoint — **only if one does not
already exist**, so a real, in-use config is never clobbered. Pass
`--force-config` to regenerate it anyway. No secrets are written or read;
the generated config uses the same dummy `api_key: "ollama"` value
`scripts/smoke-headless.sh` uses for local testing.

After running it, restart Buzz (or reload custom harnesses) so it picks up
the registration.

## Prerequisites

Same core dependency set as `docs/HEADLESS.md` step 1, plus the `acp`
extra:

```bash
uv venv --python ~/.local/bin/python3.11 .venv
uv pip install --python .venv/bin/python -e .[acp]
```

(`pyproject.toml` declares `acp = ["agent-client-protocol==0.9.0"]` —
always install via the extra rather than pinning the package directly, so
the version can't drift between this doc, the launcher's own error
message, and `pyproject.toml`.)

## Verifying it works without Buzz running

The launcher has a debug hook that resolves + runs the `~/.hermes` guard
and prints the resolved home, without touching the venv or Python at all:

```bash
bash scripts/dein-agent-buzz-launcher.sh --print-home
# -> /Users/you/.dein-agent-buzz
```

`tests/test_dein_agent_buzz_launcher_isolation.py` exercises this hook
under a fake `$HOME` to assert the isolation and scrub-then-set guarantees
hold under a wide range of poisoned ambient environments — run it with:

```bash
.venv/bin/python -m pytest tests/test_dein_agent_buzz_launcher_isolation.py
```

## What is out of scope here

- `mcpServers` beyond a stub (real MCP server wiring is a later phase).
- The `stored_session_id` doc gap in the core's session-resume semantics.
- Task 5's Desktop/Tauri layer (this document covers the `buzz-acp` spawn
  path only; the Desktop app's own persona/readiness-gating surface is not
  covered here).
- `integrations/cabinet-adapter/` — a frozen, unmaintained reference
  implementation of the core's stdio JSON-RPC embedding surface, built for
  an integration target (Cabinet) abandoned in favor of Buzz. See its own
  `README.md`.
