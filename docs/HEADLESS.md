# Running the dein agent gateway headless

This document is the from-zero recipe for starting the gateway
(`tui_gateway.entry`) as a headless child process and driving one
conversation turn over newline-delimited JSON-RPC on stdio — the exact
integration surface an external embedder (e.g. a Node/Electron adapter)
uses. It underlies `scripts/smoke-headless.sh`.

The fork has been rebranded (`scripts/rebrand.sh`, Task 2): the default home
directory is `~/.dein-agent`, `DEIN_AGENT_HOME` is the primary env var
(`HERMES_HOME` is kept only as a backward-compatible fallback), and the
model's self-identity strings no longer say "Hermes Agent". Internal module
and package names (`hermes_constants`, `hermes_cli`, `tui_gateway`, …) are
deliberately left unchanged — renaming them would break upstream
mergeability — so they still appear throughout this doc and the code below.

**This document covers only the `tui_gateway.entry` JSON-RPC-over-stdio
surface below.** It is useful as a from-zero recipe and as the smoke test's
reference, but it is **not** what Buzz runs. Buzz spawns the fork through
`scripts/dein-agent-buzz-launcher.sh`, which execs `python -m
acp_adapter.entry` (the Agent Client Protocol adapter, not `tui_gateway`)
with a hardcoded, guarded isolated home. See `docs/BUZZ.md` for that path —
registration, isolation guarantees, and how to reproduce it on a fresh
machine.

## Prerequisites

- Python 3.11–3.13 (`pyproject.toml` pins `>=3.11,<3.14`). Do not rely on a
  system Python newer than 3.13.
- [`uv`](https://github.com/astral-sh/uv) for environment management.
- A running OpenAI-compatible model endpoint. This recipe uses local
  [Ollama](https://ollama.com) at `http://127.0.0.1:11434/v1` with the
  `llama3.2:3b` model (`ollama pull llama3.2:3b`), so no external API key is
  required.

## 1. Create a minimal virtual environment

No extras are required for a headless text-only turn — no voice, browser,
or computer-use packages. The plain core dependency set (`pyproject.toml`)
is sufficient because the OpenAI-compatible ("custom"/"ollama") provider
path uses only the `openai` SDK, which is a core dependency.

```bash
uv venv --python ~/.local/bin/python3.11 .venv
uv pip install --python .venv/bin/python -e .
```

This installs ~60 packages, no CUDA/voice/browser extras, roughly 100 MB on
disk.

## 2. Write a non-interactive config

The gateway never invokes the interactive setup wizard itself (that only
lives in the separate `hermes` CLI entry point) — a missing or absent
`config.yaml` is treated as an empty config, not an error. So the config can
simply be dropped in place as a file, no wizard involved.

Point `DEIN_AGENT_HOME` (and, for backward compatibility, `HERMES_HOME` —
`DEIN_AGENT_HOME` takes precedence when both are set) at a repo-local,
git-ignored directory so this never touches a real `~/.hermes` on the
machine running it. **Export both, always** — this fork's home resolver
checks `DEIN_AGENT_HOME` first (`hermes_constants.py`), so a script that
sets only `HERMES_HOME` can be silently overridden by an ambient
`DEIN_AGENT_HOME` left over from another shell, wrapper, or launcher. This
was exactly occurrence #5 of that defect class in this fork's history — see
`.superpowers/sdd/PHASE1_DURCHSTICH/final-review.md` (C1) — and
`scripts/smoke-headless.sh` now unsets both names before setting them, then
asserts the resolved home before starting the gateway.

```bash
mkdir -p .dein-agent
cat > .dein-agent/config.yaml << 'YAML'
model:
  default: "llama3.2:3b"
  provider: "custom"          # aliases: ollama, local, vllm, llamacpp
  base_url: "http://127.0.0.1:11434/v1"
  api_key: "ollama"           # dummy value; local Ollama does not check it
  max_tokens: 8192
YAML
```

To switch to DeepSeek's native API later, replace the `model:` block with:

```yaml
model:
  default: "deepseek-v4-flash"
  provider: "deepseek"
  # api_key: "sk-..."        # or: export DEEPSEEK_API_KEY=sk-...
```

`provider: "deepseek"` alone is enough — its `base_url` is baked into the
built-in provider profile (`plugins/model-providers/deepseek/__init__.py`).
Only a key needs adding.

`scripts/smoke-headless.sh` writes exactly this file (both blocks, the
DeepSeek one commented out and inactive) on every run, so the config is
always regenerated fresh and reproducibly.

## 3. Start the gateway

```bash
unset DEIN_AGENT_HOME HERMES_HOME
export DEIN_AGENT_HOME="$(pwd)/.dein-agent"
export HERMES_HOME="$(pwd)/.dein-agent"
export PYTHONPATH="$(pwd)"
export HERMES_PYTHON_SRC_ROOT="$(pwd)"
.venv/bin/python -m tui_gateway.entry
```

Immediately on start, before reading any stdin, the gateway writes one
unprompted JSON line to stdout:

```json
{"jsonrpc": "2.0", "method": "event", "params": {"type": "gateway.ready", "payload": {...}}}
```

Treat receipt of `gateway.ready` as "the gateway is up." There is no other
handshake method.

## 4. Drive one conversation turn

All frames are one JSON object per line (newline-delimited), both ways.

**Create a session** (write to the gateway's stdin):

```json
{"id": "1", "jsonrpc": "2.0", "method": "session.create", "params": {}}
```

Response carries `result.session_id` — every subsequent call needs it.
Note `result.info.lazy: true`: the actual agent build happens
asynchronously right after this response; `prompt.submit` transparently
waits for it internally, so no extra "wait until ready" call is needed —
just budget extra timeout headroom for the first turn.

**Send a message:**

```json
{"id": "2", "jsonrpc": "2.0", "method": "prompt.submit", "params": {"session_id": "<SID>", "text": "Say hello in one sentence."}}
```

The reply to `prompt.submit` itself is just an ack — the actual assistant
text streams back exclusively as `event` notifications on stdout, in this
order for a plain text-only turn:

1. `message.start`
2. `message.delta` (zero or more, one per streamed chunk, `payload.text`)
3. `message.complete` — terminal event, `payload.status` is one of
   `"complete" | "interrupted" | "error"`; `payload.text` is the full
   final assistant text.

A `session.info` event may also appear at any point (agent state
changed) — safe to ignore for a minimal integration.

**Close the session (optional, graceful):**

```json
{"id": "3", "jsonrpc": "2.0", "method": "session.close", "params": {"session_id": "<SID>"}}
```

Then close stdin, or send `SIGTERM` (handled gracefully, default 1s grace
period). Do not rely on `SIGINT`/Ctrl-C to interrupt a turn — the gateway
ignores `SIGINT`; use the JSON-RPC `session.interrupt` method instead.

## 5. Run the smoke test

```bash
bash scripts/smoke-headless.sh
```

This script performs steps 1–4 end to end against local Ollama and prints
`SMOKE OK` plus the model's actual reply on success, exiting non-zero with
a diagnostic (including the gateway's stderr tail) on any failure or
timeout. See that script and `scripts/smoke_headless_driver.py` for the
exact JSON-RPC transcript it drives.

## Model choice

`llama3.2:3b` is a small, non-reasoning model: on CPU-only local Ollama
inference on the reference machine, a single turn completes in roughly 6
seconds, so the smoke test's timeouts (`scripts/smoke_headless_driver.py`)
are sized in the tens-of-seconds range rather than minutes. An earlier
version of this recipe used `qwen3:4b`, a reasoning model — that model is no
longer available on the reference machine, and reasoning models also need a
much larger `max_tokens` budget (the whole budget can otherwise be consumed
by internal reasoning before any visible `content` is produced) and
proportionally longer timeouts. If you swap in a reasoning model, widen
`max_tokens` and the driver's timeout constants accordingly.
