#!/usr/bin/env bash
# Headless smoke test for the dein agent gateway (Task 1 — Phase 1 Durchstich).
#
# Boots `python -m tui_gateway.entry` as a child process, drives it over
# newline-delimited JSON-RPC on stdio exactly as an external embedder (any
# Node/TypeScript host driving the core's stdio JSON-RPC surface — see
# integrations/cabinet-adapter/README.md for a frozen reference
# implementation of that surface) would, and verifies that one full
# conversation turn completes against a local Ollama model.
#
# Usage:
#   bash scripts/smoke-headless.sh
#
# Reproducible from a clean shell: no interactive prompts, no external API
# key. Requires a local Ollama server at http://127.0.0.1:11434 serving the
# model configured in .dein-agent/config.yaml (default: llama3.2:3b).
#
# Isolation: this script's own DEIN_AGENT_HOME/HERMES_HOME exports below are
# the ONLY thing standing between this run and the operator's real ~/.hermes
# (occurrence #5 of the isolation-fallback defect class was exactly a script
# in this position exporting only one of the two names — see
# .superpowers/sdd/PHASE1_DURCHSTICH/final-review.md, C1). Both names are
# unset from any inherited value and then set to the same repo-local path,
# and step 4 below asserts the resolved home actually matches before driving
# the gateway.
#
# Exit code: 0 on a successful turn ("SMOKE OK" printed), 1 otherwise.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

VENV_DIR="${REPO_ROOT}/.venv"
HERMES_HOME_DIR="${REPO_ROOT}/.dein-agent"
CONFIG_FILE="${HERMES_HOME_DIR}/config.yaml"

UV_BIN="${UV_BIN:-$HOME/.local/bin/uv}"
PY311_BIN="${PY311_BIN:-$HOME/.local/bin/python3.11}"

log() { printf '[smoke-headless] %s\n' "$*" >&2; }

# --- 1. Ensure a minimal venv exists (bootstrap on first run only) ---------
if [ ! -x "${VENV_DIR}/bin/python" ]; then
  log "No venv at ${VENV_DIR} — bootstrapping (uv venv + editable install, no extras)."
  if [ ! -x "${UV_BIN}" ]; then
    log "ERROR: uv not found at ${UV_BIN}. Install uv or set UV_BIN." >&2
    exit 1
  fi
  "${UV_BIN}" venv --python "${PY311_BIN}" "${VENV_DIR}"
  "${UV_BIN}" pip install --python "${VENV_DIR}/bin/python" -e "${REPO_ROOT}"
fi
PYTHON_BIN="${VENV_DIR}/bin/python"

# --- 2. Non-interactively (re)generate the headless config -----------------
# Repo-local home (gitignored) — never touches the real ~/.hermes.
mkdir -p "${HERMES_HOME_DIR}"
cat > "${CONFIG_FILE}" << 'YAML'
# Headless smoke-test config (Task 1).
# Regenerated non-interactively by scripts/smoke-headless.sh — see docs/HEADLESS.md.
# Do not hand-edit for production; this file lives under a repo-local, isolated
# home (.dein-agent/, gitignored) so it never touches the real ~/.hermes on this
# machine.

# --- ACTIVE: local Ollama, OpenAI-compatible endpoint -----------------------
model:
  default: "llama3.2:3b"
  provider: "custom"          # aliases: ollama, local, vllm, llamacpp all map to the same profile
  base_url: "http://127.0.0.1:11434/v1"
  api_key: "ollama"           # dummy value; local Ollama does not check it
  max_tokens: 8192

# --- PREPARED, INACTIVE: DeepSeek native API --------------------------------
# `provider: "deepseek"` alone is enough — base_url is baked into the built-in
# DeepSeek provider profile (plugins/model-providers/deepseek/__init__.py).
# To switch to production: comment out the ACTIVE `model:` block above,
# uncomment this block, and supply a key via DEEPSEEK_API_KEY (env var) or
# the commented `api_key` line below. No other change is required.
#
# model:
#   default: "deepseek-v4-flash"
#   provider: "deepseek"
#   # api_key: "sk-..."        # or: export DEEPSEEK_API_KEY=sk-...
YAML
log "Wrote ${CONFIG_FILE}"

# --- 3. Quick reachability check for the local model endpoint --------------
if command -v curl >/dev/null 2>&1; then
  if ! curl -s -m 3 http://127.0.0.1:11434/v1/models >/dev/null; then
    log "ERROR: local Ollama endpoint http://127.0.0.1:11434 is not reachable."
    log "Start Ollama and 'ollama pull llama3.2:3b' before running this smoke test."
    exit 1
  fi
fi

# --- 4. Drive the gateway over stdio JSON-RPC -------------------------------
# Scrub-then-set (occurrence #5 fix, C1): unset both home-resolving names
# from anything inherited from the caller's shell, then set both to the
# same repo-local, isolated path — DEIN_AGENT_HOME now takes precedence over
# HERMES_HOME (hermes_constants.py), so exporting only one of the two is not
# sufficient; an ambient value for the other would silently win.
unset DEIN_AGENT_HOME HERMES_HOME
export DEIN_AGENT_HOME="${HERMES_HOME_DIR}"
export HERMES_HOME="${HERMES_HOME_DIR}"
export PYTHONPATH="${REPO_ROOT}"
export HERMES_PYTHON_SRC_ROOT="${REPO_ROOT}"

# Precondition: prove the resolver actually lands on the isolated path before
# driving the gateway at all — this is the exact assertion whose absence let
# occurrence #5 through. Regression case: a poisoned DEIN_AGENT_HOME must
# NOT be able to survive the unset above and win over our own export.
RESOLVED_HOME="$("${PYTHON_BIN}" -c "from hermes_constants import get_hermes_home; print(get_hermes_home())")"
if [ "${RESOLVED_HOME}" != "${HERMES_HOME_DIR}" ]; then
  log "ERROR: home resolution precondition failed."
  log "  expected: ${HERMES_HOME_DIR}"
  log "  resolved: ${RESOLVED_HOME}"
  log "  Refusing to start — see final-review.md C1 for why this check exists."
  exit 1
fi
log "Home resolution precondition OK: ${RESOLVED_HOME}"

exec "${PYTHON_BIN}" "${SCRIPT_DIR}/smoke_headless_driver.py"
