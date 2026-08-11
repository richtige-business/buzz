#!/usr/bin/env bash
# ACP launcher for the "dein-agent" runtime registered in Buzz (Task 4, Phase 1
# Durchstich).
#
# Buzz's `AcpClient::spawn` (crates/buzz-acp/src/acp.rs) runs whatever
# `agent_command` a persona/custom-harness config supplies, with the harness
# process's own ambient environment inherited into the child (see
# `docs/BUZZ.md` and the Task 4 report for the full recon). Buzz provides
# NO per-agent HOME isolation and does nothing special with HERMES_HOME or
# DEIN_AGENT_HOME — so nothing protects the operator's real ~/.hermes install
# except this script explicitly overriding the home directory before exec'ing
# the core.
#
# Fix-round-1 note (task-4-review.md, Critical-1): an earlier version of this
# script read its isolated-home path from an ambient env var
# (`DEIN_AGENT_BUZZ_HOME`), which meant a poisoned ambient environment could
# still defeat the isolation guarantee via a THIRD variable name, after the
# first two (HERMES_HOME, DEIN_AGENT_HOME) were correctly hardened. Fixed by:
#   1. The isolated home is now derived (hardcoded), not read from any
#      environment variable of any name.
#   2. The only override mechanism is an explicit `--home PATH` argument on
#      THIS script's own command line — never an env var — because Buzz's
#      custom-harness schema, a shell profile, a `.env` file, or a future
#      persona `env` block can set arbitrary environment variables, but none
#      of them can inject a command-line argument into an invocation someone
#      did not literally write. Dev/test use only.
#   3. A hard guard refuses to start (loud error, exit 1) if the resolved
#      home is, or resolves through symlinks into, the operator's real
#      ~/.hermes — belt-and-braces so a future regression fails closed
#      instead of silently leaking.
#
# This script is the exact `command` Buzz's custom-harness JSON
# (`<Buzz-app-data>/custom_harnesses/dein-agent.json`) points `command` at.
# It must not depend on Buzz's cwd (Buzz does not set one) or on any
# ambient env var the harness process happens to have.
#
# See: .superpowers/sdd/PHASE1_DURCHSTICH/task-4-report.md

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# The isolated home AND the guard's "what is the real ~/.hermes" reference
# below are BOTH derived from this single $HOME value, so they always move
# together: whatever $HOME resolves to at invocation time, the isolated home
# is "$HOME/.dein-agent-buzz" and the forbidden zone is "$HOME/.hermes" —
# there is no scenario where one derivation uses a different source than the
# other, which is what makes the guard meaningful rather than decorative.
# (An attacker who fully controls $HOME controls where BOTH land, but cannot
# make the isolated home coincide with the operator's REAL ~/.hermes without
# also making $HOME equal the operator's real $HOME — at which point they
# already have that level of control over the whole process environment.)
if [ -z "${HOME:-}" ]; then
  echo "dein-agent-buzz-launcher: \$HOME is unset in the environment Buzz spawned this with — refusing to guess a home directory." >&2
  exit 1
fi
REAL_HOME="${HOME}"

# --- Isolated home: HARD-CODED, not read from any environment variable ----
# This is the fix for Critical-1. There is no environment variable of any
# name — HERMES_HOME, DEIN_AGENT_HOME, DEIN_AGENT_BUZZ_HOME, HOME, XDG_*,
# or anything else — that can change where this resolves.
DEIN_AGENT_BUZZ_HOME="${REAL_HOME}/.dein-agent-buzz"

# The ONLY supported override: an explicit --home PATH on this script's own
# argv. Dev/test use only — never set this via env, config, or a persona
# `env` block; it exists so this repo's own isolation test can point the
# guard/resolution at a disposable tmp directory without touching
# ~/.dein-agent-buzz. Even when used, the guard below still applies.
PRINT_HOME_ONLY=0
while [ $# -gt 0 ]; do
  case "$1" in
    --home)
      DEIN_AGENT_BUZZ_HOME="$2"
      shift 2
      ;;
    --home=*)
      DEIN_AGENT_BUZZ_HOME="${1#--home=}"
      shift
      ;;
    --print-home)
      # Test/debug hook: resolve + guard, print the resolved home, exit —
      # without touching the venv or python at all. Used by
      # tests/test_dein_agent_buzz_launcher_isolation.py so the isolation
      # contract can be asserted fast and directly, independent of the ACP
      # handshake.
      PRINT_HOME_ONLY=1
      shift
      ;;
    *)
      break
      ;;
  esac
done

# --- Guard: refuse to ever resolve into the real ~/.hermes -----------------
# Belt-and-braces per task-4-review.md: even if a future change
# reintroduces an ambient-influenced path, or --home is misused, fail
# loudly here rather than silently spawning the core against the operator's
# live install with its live credentials.
REAL_HERMES_HOME="${REAL_HOME}/.hermes"

_resolve() {
  # Resolve symlinks when the path exists; fall back to the literal
  # (absolute-enough for our comparison) path when it doesn't exist yet —
  # `mkdir -p` for the isolated home runs AFTER this guard, so on first run
  # it legitimately doesn't exist, and a nonexistent path cannot be a
  # symlink into ~/.hermes.
  #
  # Fail CLOSED, not open, when we cannot resolve symlinks: without
  # `realpath`, a path that DOES exist (e.g. a symlinked --home) cannot be
  # proven safe by string comparison alone, so refuse to start rather than
  # silently falling back to a literal-string compare that a symlink would
  # defeat (M7, final-review.md).
  if [ -e "$1" ]; then
    if command -v realpath >/dev/null 2>&1; then
      realpath "$1"
    elif command -v python3 >/dev/null 2>&1; then
      python3 -c 'import os,sys; print(os.path.realpath(sys.argv[1]))' "$1"
    else
      echo "dein-agent-buzz-launcher: REFUSING TO START." >&2
      echo "  Cannot resolve symlinks for '$1' — neither 'realpath' nor" >&2
      echo "  'python3' is available, so a symlinked path into the real" >&2
      echo "  ~/.hermes cannot be ruled out. Failing closed rather than" >&2
      echo "  falling back to an unsafe literal-string comparison." >&2
      exit 1
    fi
  else
    echo "$1"
  fi
}

RESOLVED_HOME="$(_resolve "${DEIN_AGENT_BUZZ_HOME}")"
RESOLVED_HERMES="$(_resolve "${REAL_HERMES_HOME}")"

case "${RESOLVED_HOME}/" in
  "${RESOLVED_HERMES}/"*)
    echo "dein-agent-buzz-launcher: REFUSING TO START." >&2
    echo "  Resolved isolated home '${RESOLVED_HOME}'" >&2
    echo "  is the operator's real Hermes install ('${RESOLVED_HERMES}') or lies" >&2
    echo "  inside it. This launcher must never point the core at the" >&2
    echo "  operator's live ~/.hermes and its credentials." >&2
    echo "  This is a hard stop, not a warning — fix the --home / derivation" >&2
    echo "  that produced this path before retrying." >&2
    exit 1
    ;;
esac

if [ "${PRINT_HOME_ONLY}" = "1" ]; then
  echo "${RESOLVED_HOME}"
  exit 0
fi

# --- Scrub-then-set: the structural fix for the whole defect class (I4) ----
# Pinning individual variable NAMES (DEIN_AGENT_HOME, HERMES_HOME) is not
# sufficient: the core reads on the order of 300 distinct HERMES_* variables,
# several of which relocate state or executables independently of the home
# (HERMES_BUNDLES_DIR, HERMES_MANAGED_DIR, HERMES_KANBAN_HOME,
# HERMES_KANBAN_WORKSPACES_ROOT, HERMES_KANBAN_ATTACHMENTS_ROOT,
# HERMES_TUI_DIR, HERMES_RPC_DIR, HERMES_OPTIONAL_SKILLS,
# HERMES_OPTIONAL_MCPS, HERMES_BUNDLED_SKILLS, HERMES_LAZY_INSTALL_TARGET,
# HERMES_BIN, HERMES_CA_BUNDLE, ... — this is not an exhaustive list, that is
# the point). Four fixes so far each closed one name at a time; this closes
# the whole surface at once: unset every ambient HERMES_*/DEIN_AGENT_*
# variable this process inherited from Buzz, THEN set exactly the handful we
# intend below. The isolation property this establishes is "no unrecognized
# HERMES_*/DEIN_AGENT_* variable survives into the child", not "these N
# names are individually hardened" — see
# tests/test_dein_agent_buzz_launcher_isolation.py for the test that checks
# the property rather than enumerating names.
#
# Capture the one ambient variable we deliberately allow to pass through
# (see the HERMES_ACP_SKIP_CONFIGURED_MCP comment below) BEFORE scrubbing,
# since after this loop it will no longer be in the environment to read.
_ambient_skip_mcp="${HERMES_ACP_SKIP_CONFIGURED_MCP:-}"
for _scrub_var in $(compgen -v | grep -E '^(HERMES_|DEIN_AGENT_)'); do
  # Never unset this script's OWN local derived variable — it is not an
  # ambient/inherited value (it is never read from the environment, only
  # ever assigned above from $HOME/--home), and unsetting it here would
  # blow away the value the export lines below still need.
  if [ "${_scrub_var}" = "DEIN_AGENT_BUZZ_HOME" ]; then
    continue
  fi
  unset "${_scrub_var}"
done
unset _scrub_var

# These variable NAMES are set unconditionally (defense-in-depth:
# hermes_constants._hermes_home_from_env() checks DEIN_AGENT_HOME first,
# then HERMES_HOME; a handful of older call sites elsewhere in the codebase
# historically read HERMES_HOME directly). Their VALUE is always the
# hardcoded/guarded ${DEIN_AGENT_BUZZ_HOME} above — never anything read back
# out of the (now-scrubbed) ambient environment under either name.
export DEIN_AGENT_HOME="${DEIN_AGENT_BUZZ_HOME}"
export HERMES_HOME="${DEIN_AGENT_BUZZ_HOME}"

# Required for `import hermes_bootstrap` / `import hermes_constants` at the
# very top of acp_adapter/entry.py to succeed regardless of Buzz's cwd —
# Buzz's AcpClient::spawn does not set a child cwd, so we cannot rely on one.
export PYTHONPATH="${REPO_ROOT}"
export HERMES_PYTHON_SRC_ROOT="${REPO_ROOT}"

# Skip Hermes' own global MCP-server auto-start at ACP-initialize time so the
# handshake with Buzz stays fast. Not a home-isolation concern — reading an
# ambient value here only affects MCP-discovery timing, never where state is
# stored, so this one is deliberately re-admitted after the scrub above
# (captured into ${_ambient_skip_mcp} before it ran) rather than blocked.
export HERMES_ACP_SKIP_CONFIGURED_MCP="${_ambient_skip_mcp:-1}"
unset _ambient_skip_mcp

mkdir -p "${DEIN_AGENT_BUZZ_HOME}"

PYTHON_BIN="${REPO_ROOT}/.venv/bin/python"
if [ ! -x "${PYTHON_BIN}" ]; then
  # Use the `[acp]` extra rather than pinning agent-client-protocol directly
  # here, so this hint can never drift from pyproject.toml's own declared
  # version (`acp = ["agent-client-protocol==0.9.0"]`) — see M6,
  # final-review.md.
  echo "dein-agent-buzz-launcher: no venv at ${PYTHON_BIN}. Run 'uv venv --python python3.11 ${REPO_ROOT}/.venv && uv pip install --python ${PYTHON_BIN} -e ${REPO_ROOT}[acp]' first." >&2
  exit 1
fi

exec "${PYTHON_BIN}" -m acp_adapter.entry "$@"
