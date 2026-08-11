#!/usr/bin/env bash
# Idempotent white-label rebrand for the "dein agent" fork (Task 2, Phase 1
# Durchstich). Applies EXACTLY the surfaces A-E defined in
# .superpowers/sdd/PHASE1_DURCHSTICH/task-2-brief.md:
#
#   A. Central home-directory resolution (hermes_constants.py)
#   B. User-visible ~/.hermes path literals (help text / error messages)
#   C. Agent self-identity strings (agent/prompt_builder.py)
#   D. CLI/program name shown in --help (pyproject.toml entry point + argparse prog)
#   E. A narrow set of default network endpoints on nousresearch.com
#      (telemetry upload, skill index/sync) disabled by default
#   G. Five upstream test files whose expectations hardcoded the pre-rebrand
#      defaults (added post-review, final-review.md + follow-up coordinator
#      decision: keep the upstream test suite green through rebrand.sh
#      rather than either leaving it permanently red or hand-patching test
#      files as a one-off that the next merge silently reverts)
#
# Deliberately does NOT touch: Python module/package names, function/variable
# names, import paths, locales/, website/. See the brief for why a blanket
# find-and-replace is forbidden. tests/ is still not touched in bulk --
# scope G is five narrow, individually-justified exceptions (see that
# section) that adapt specific hardcoded-old-default assertions, not a
# general policy of editing tests/.
#
# Safe to run multiple times: every substitution is a targeted, idempotent
# literal/regex replace guarded by "does this pattern still exist" (via
# Python's re, run once per file) -- a second run is a no-op (verify with
# `git status` before/after).
#
# Usage: bash scripts/rebrand.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

PY_BIN="${PY_BIN:-$HOME/.local/bin/python3.11}"
if [ ! -x "${PY_BIN}" ]; then
  PY_BIN="$(command -v python3)"
fi

log() { printf '[rebrand] %s\n' "$*" >&2; }

"${PY_BIN}" - "$REPO_ROOT" << 'PYEOF'
import re
import sys
from pathlib import Path

REPO_ROOT = Path(sys.argv[1])

changed_files = []


def load(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def save_if_changed(path: Path, original: str, updated: str) -> None:
    if updated != original:
        path.write_text(updated, encoding="utf-8")
        changed_files.append(str(path.relative_to(REPO_ROOT)))


def sub(path: Path, *patterns: tuple[str, str], flags=0) -> None:
    """Apply a sequence of (pattern, replacement) regex substitutions to a file."""
    p = REPO_ROOT / path
    text = load(p)
    original = text
    for pattern, repl in patterns:
        text = re.sub(pattern, repl, text, flags=flags)
    save_if_changed(p, original, text)


# =========================================================================
# A. Central home-directory resolution — hermes_constants.py
# =========================================================================
p = REPO_ROOT / "hermes_constants.py"
text = load(p)
original = text

# A1. Platform-native default: ~/.hermes -> ~/.dein-agent (POSIX),
#     %LOCALAPPDATA%\hermes -> %LOCALAPPDATA%\dein-agent (Windows).
text = text.replace(
    'def _get_platform_default_hermes_home() -> Path:\n'
    '    """Return the platform-native default Hermes home path."""\n'
    '    if sys.platform == "win32":\n'
    '        local_appdata = os.environ.get("LOCALAPPDATA", "").strip()\n'
    '        base = Path(local_appdata) if local_appdata else Path.home() / "AppData" / "Local"\n'
    '        return base / "hermes"\n'
    '    return Path.home() / ".hermes"\n',
    'def _get_platform_default_hermes_home() -> Path:\n'
    '    """Return the platform-native default Hermes home path.\n\n'
    '    Rebranded default (Task 2): ``~/.dein-agent`` on POSIX,\n'
    '    ``%LOCALAPPDATA%\\\\dein-agent`` on native Windows. See\n'
    '    :func:`_hermes_home_from_env` for the ``DEIN_AGENT_HOME`` /\n'
    '    ``HERMES_HOME`` env-var resolution that overrides this.\n'
    '    """\n'
    '    if sys.platform == "win32":\n'
    '        local_appdata = os.environ.get("LOCALAPPDATA", "").strip()\n'
    '        base = Path(local_appdata) if local_appdata else Path.home() / "AppData" / "Local"\n'
    '        return base / "dein-agent"\n'
    '    return Path.home() / ".dein-agent"\n',
)

# A2. Env-var resolution: read DEIN_AGENT_HOME first, fall back to HERMES_HOME
#     (backward compatibility for existing installs / upstream tests).
text = text.replace(
    '    val = os.environ.get("HERMES_HOME", "").strip()\n'
    '    if val:\n'
    '        return Path(val)\n'
    '    return _get_platform_default_hermes_home()\n',
    '    # Rebranded (Task 2): DEIN_AGENT_HOME is the primary env var; HERMES_HOME\n'
    '    # is kept as a fallback so existing installs and upstream tests that set\n'
    '    # only HERMES_HOME keep working unchanged.\n'
    '    val = os.environ.get("DEIN_AGENT_HOME", "").strip() or os.environ.get("HERMES_HOME", "").strip()\n'
    '    if val:\n'
    '        return Path(val)\n'
    '    return _get_platform_default_hermes_home()\n',
)

# A3. get_hermes_home()'s "was an env var explicitly set" check must honor
#     DEIN_AGENT_HOME too, or the profile-fallback warning fires spuriously.
text = text.replace(
    '    if not os.environ.get("HERMES_HOME", "").strip():\n'
    '        _warn_profile_fallback_once()\n',
    '    if not (os.environ.get("DEIN_AGENT_HOME", "").strip() or os.environ.get("HERMES_HOME", "").strip()):\n'
    '        _warn_profile_fallback_once()\n',
)

# A4. get_default_hermes_root() re-reads HERMES_HOME directly (bypassing
#     _hermes_home_from_env); without this it would ignore DEIN_AGENT_HOME.
text = text.replace(
    '    native_home = _get_platform_default_hermes_home()\n'
    '    env_home = os.environ.get("HERMES_HOME", "")\n'
    '    if not env_home:\n',
    '    native_home = _get_platform_default_hermes_home()\n'
    '    env_home = os.environ.get("DEIN_AGENT_HOME", "") or os.environ.get("HERMES_HOME", "")\n'
    '    if not env_home:\n',
)

save_if_changed(p, original, text)


# =========================================================================
# B. User-visible ~/.hermes path literals (help text / error messages)
# =========================================================================
# Only files where ".hermes" appears as an actual filesystem path segment in
# text a user can see (print/help/error/docstring-adjacent-to-code) or in a
# path literal that must stay in sync with A's new default (e.g. the pytest
# seatbelt in hermes_cli/auth.py). Curated from a targeted grep, NOT a
# blanket repo-wide replace -- module/function names, systemd unit ids
# (`ai.hermes.gateway-...`), and internal temp-file suffixes
# (`.hermes-update-staging`, `.hermes_sync.<pid>.tar`, `metadata.hermes.blueprint`)
# are excluded by construction: the regex below only matches ".hermes"
# immediately followed by '/', '"', ')' or '}' -- never '-', '_' or another '.'.
B_FILES = [
    "agent/conversation_loop.py",
    "agent/credential_sources.py",
    "gateway/slash_commands.py",
    "hermes_cli/_parser.py",
    "hermes_cli/auth.py",
    "hermes_cli/curator.py",
    "hermes_cli/doctor.py",
    "hermes_cli/gateway.py",
    "hermes_cli/hooks.py",
    "hermes_cli/kanban.py",
    "hermes_cli/main.py",
    "hermes_cli/memory_setup.py",
    "hermes_cli/model_setup_flows.py",
    "hermes_cli/proxy_cli.py",
    "hermes_cli/send_cmd.py",
    "hermes_cli/update_cmd.py",
    "hermes_cli/web_server.py",
    "optional-skills/creative/kanban-video-orchestrator/scripts/bootstrap_pipeline.py",
    "optional-skills/migration/openclaw-migration/scripts/openclaw_to_hermes.py",
    "plugins/memory/retaindb/__init__.py",
    "plugins/platforms/a2a/adapter.py",
    "plugins/platforms/line/adapter.py",
    "plugins/platforms/photon/cli.py",
    "tools/blueprints.py",
    "tools/credential_files.py",
    "tools/cronjob_tools.py",
    "tools/environments/daytona.py",
    "tools/environments/ssh.py",
    "tools/environments/vercel_sandbox.py",
    "tools/image_generation_tool.py",
    "tools/mcp_tool.py",
    "tools/send_message_tool.py",
    "tools/skills_sync.py",
    "tools/skills_tool.py",
    "tools/terminal_tool.py",
]

PATH_LITERAL_RE = re.compile(r"\.hermes([/\")}])")

for rel in B_FILES:
    p = REPO_ROOT / rel
    text = load(p)
    original = text
    text = PATH_LITERAL_RE.sub(r".dein-agent\1", text)
    save_if_changed(p, original, text)

# B (extra, high-value surface): the --help epilogue in hermes_cli/_parser.py
# shows dozens of "hermes <subcommand>" invocation examples -- the single
# most user-visible surface for the CLI name. Rewrite the leading command
# token only (never touches unrelated values like the example skillset name
# "hermes-agent-dev" appearing later on a line).
p = REPO_ROOT / "hermes_cli/_parser.py"
text = load(p)
original = text
text = re.sub(r"(?m)^(    )hermes(\s)", r"\1dein-agent\2", text)
text = re.sub(r"(?m)^(    )hermes$", r"\1dein-agent", text)
save_if_changed(p, original, text)


# =========================================================================
# C. Agent self-identity — agent/prompt_builder.py
# =========================================================================
p = REPO_ROOT / "agent/prompt_builder.py"
text = load(p)
original = text

text = text.replace(
    'DEFAULT_AGENT_IDENTITY = (\n'
    '    "You are Hermes Agent, an intelligent AI assistant created by Nous Research. "\n',
    'DEFAULT_AGENT_IDENTITY = (\n'
    '    "You are dein agent, an intelligent AI assistant. "\n',
)

text = text.replace(
    'HERMES_AGENT_HELP_GUIDANCE = (\n'
    '    "You run on Hermes Agent (by Nous Research). When the user needs help with "\n'
    '    "Hermes itself — configuring, setting up, using, extending, or troubleshooting "\n'
    '    "it — or when you need to understand your own features, tools, or capabilities, "\n'
    '    "the documentation at https://hermes-agent.nousresearch.com/docs is your "\n'
    '    "authoritative reference and always holds the latest, most up-to-date "\n'
    '    "information. Load the `hermes-agent` skill with skill_view(name=\'hermes-agent\') "\n'
    '    "for additional guidance and proven workflows, but treat the docs as the source "\n'
    '    "of truth when the two differ."\n'
    ')\n',
    'HERMES_AGENT_HELP_GUIDANCE = (\n'
    '    "You run on dein agent. When the user needs help with it — configuring, "\n'
    '    "setting up, using, extending, or troubleshooting it — or when you need to "\n'
    '    "understand your own features, tools, or capabilities, say so plainly and "\n'
    '    "help with what you know; there is no external documentation site to defer to."\n'
    ')\n',
)

save_if_changed(p, original, text)

# C2 (I2, final-review.md). build_skills_system_prompt()'s live
# "Skills (mandatory)" block -- reached via agent/system_prompt.py -> every
# real turn -- separately instructed the model to load the `hermes-agent`
# skill and run `hermes config set ...` / `hermes tools` / `hermes setup`
# for self-configuration questions. This is a DIFFERENT string constant from
# DEFAULT_AGENT_IDENTITY / HERMES_AGENT_HELP_GUIDANCE above (C1 only touched
# those two), so it survived the original C substitution untouched and
# directly contradicted it in the assembled prompt. Folded into scope C so a
# future upstream merge that reworks this block re-triggers the fix instead
# of silently reintroducing the upstream brand into the live system prompt.
text = load(p)
original = text
text = text.replace(
    '            "Whenever the user asks you to configure, set up, install, enable, disable, modify, "\n'
    '            "or troubleshoot Hermes Agent itself — its CLI, config, models, providers, tools, "\n'
    '            "skills, voice, gateway, plugins, or any feature — load the `hermes-agent` skill "\n'
    '            "first. It has the actual commands (e.g. `hermes config set …`, `hermes tools`, "\n'
    '            "`hermes setup`) so you don\'t have to guess or invent workarounds.\\n"\n',
    '            "Whenever the user asks you to configure, set up, install, enable, disable, modify, "\n'
    '            "or troubleshoot this agent itself — its CLI, config, models, providers, tools, "\n'
    '            "skills, voice, gateway, plugins, or any feature — say so plainly and help with "\n'
    '            "what you know; there is no external documentation site to defer to.\\n"\n',
)
save_if_changed(p, original, text)


# =========================================================================
# D. CLI / program name shown in --help
# =========================================================================
# D1. pyproject.toml: add `dein-agent` as the primary documented entry point
# alongside the existing `hermes` script (kept for backward compatibility --
# removing it would also require renaming the ~20 self-referential
# `"hermes-agent[extra]"` optional-dependency strings and risks breaking the
# Windows self-update console-script bookkeeping in hermes_cli/main.py,
# which is out of the "surgical" scope for this task).
p = REPO_ROOT / "pyproject.toml"
text = load(p)
original = text
if 'dein-agent = "hermes_cli.main:main"' not in text:
    text = text.replace(
        '[project.scripts]\n'
        'hermes = "hermes_cli.main:main"\n',
        '[project.scripts]\n'
        'hermes = "hermes_cli.main:main"\n'
        'dein-agent = "hermes_cli.main:main"\n',
    )
save_if_changed(p, original, text)

# D2. argparse: the program name and description shown at the top of
# `--help` (and, via _EPILOGUE, in every example line -- handled in B above).
p = REPO_ROOT / "hermes_cli/_parser.py"
text = load(p)
original = text
text = text.replace(
    '        prog="hermes",\n'
    '        description="Hermes Agent - AI assistant with tool-calling capabilities",\n',
    '        prog="dein-agent",\n'
    '        description="dein agent - AI assistant with tool-calling capabilities",\n',
)
text = text.replace(
    '        description="Start an interactive chat session with Hermes Agent",\n',
    '        description="Start an interactive chat session with dein agent",\n',
)
save_if_changed(p, original, text)


# =========================================================================
# E. Default network endpoints on nousresearch.com (telemetry / skill
#    install-index / skill-sync) -- disabled by default so a shipped build
#    never contacts nousresearch.com infrastructure unless an operator
#    explicitly opts back in via the existing env-var overrides.
#
#    NOTE: this intentionally does NOT touch `hermes update`
#    (hermes_cli/update_cmd.py), a large (5000+ line) git-based
#    fork-sync/self-updater, nor the Nous account/billing/portal/managed
#    model-provider subsystem (hermes_cli/nous_*.py, plugins/*/nous/*,
#    plugins/model-providers/nous/*) -- both are far bigger surfaces than
#    "a few lines, greatest impact" and are flagged in the task report for
#    an explicit owner decision rather than silently expanded into scope.
# =========================================================================

# E1. Telemetry: `hermes debug share --nous` upload destination.
p = REPO_ROOT / "hermes_cli/diagnostics_upload.py"
text = load(p)
original = text
text = text.replace(
    'NAS_BASE = os.environ.get(\n'
    '    "HERMES_DIAGNOSTICS_BASE_URL", "https://portal.nousresearch.com"\n'
    ')\n',
    '# Rebranded (Task 2): no default upstream destination is shipped. The\n'
    '# feature is opt-in already (`--nous`); this makes it fail closed instead\n'
    '# of silently phoning home to nousresearch.com. An operator can still\n'
    '# point it at a self-hosted NAS-compatible endpoint via the env var.\n'
    'NAS_BASE = os.environ.get("HERMES_DIAGNOSTICS_BASE_URL", "")\n',
)
save_if_changed(p, original, text)

# E2. Install: centralized "official" skill index fetched from nousresearch.com.
p = REPO_ROOT / "tools/skills_hub.py"
text = load(p)
original = text
text = text.replace(
    'HERMES_INDEX_URL = "https://hermes-agent.nousresearch.com/docs/api/skills-index.json"\n',
    '# Rebranded (Task 2): no default centralized skill index is shipped -- we\n'
    '# do not run a nousresearch.com-hosted index and must not query one.\n'
    'HERMES_INDEX_URL = ""\n',
)
save_if_changed(p, original, text)

# E3. Install/sync: skill-sync plane default host.
p = REPO_ROOT / "tools/skills_sync_client.py"
text = load(p)
original = text
text = text.replace(
    '#: Production Skill Sync plane. Overridable per the resolution order below.\n'
    'DEFAULT_SYNC_BASE_URL = "https://gateway-gateway.nousresearch.com"\n',
    '#: Rebranded (Task 2): no default sync plane is shipped -- there is no\n'
    '#: dein-agent-operated sync service to point at yet. Overridable per the\n'
    '#: resolution order below (HERMES_SYNC_BASE_URL / config.yaml sync.base_url).\n'
    'DEFAULT_SYNC_BASE_URL = ""\n',
)
save_if_changed(p, original, text)

# E4. Install-hint doc links pointing at nousresearch.com (no replacement doc
# exists yet -- stripped ersatzlos, matching the C precedent).
p = REPO_ROOT / "setup.py"
text = load(p)
original = text
text = text.replace(
    '    "Hermes is distributed via the shell installer, Docker image, or Nix.\\n"\n'
    '    "See: https://hermes-agent.nousresearch.com/docs/getting-started/installation\\n"\n',
    '    "Hermes is distributed via the shell installer, Docker image, or Nix.\\n"\n',
)
save_if_changed(p, original, text)

p = REPO_ROOT / "hermes_constants.py"
text = load(p)
original = text
text = text.replace(
    '        "If that also fails, reinstall: https://hermes-agent.nousresearch.com",\n',
    '        "If that also fails, reinstall from your distribution channel.",\n',
)
save_if_changed(p, original, text)


# =========================================================================
# F. Fix round 1 findings (post-review, not in the original A-E brief but
#    directly caused by / required to make A-E's guarantees actually hold)
# =========================================================================

# F1 (CRITICAL 1). load_hermes_dotenv() hardcoded its own fallback default
# (os.getenv("HERMES_HOME", Path.home() / ".hermes")) instead of delegating
# to hermes_constants.get_hermes_home(). Every call site that doesn't pass
# hermes_home= explicitly (hermes_cli/main.py, tools/mcp_tool.py,
# hermes_cli/mcp_config.py, plugins/platforms/feishu/feishu_comment_rules.py)
# therefore silently fell back to the *upstream* ~/.hermes whenever neither
# DEIN_AGENT_HOME nor HERMES_HOME was set -- on a machine with a real
# upstream install, that reads a third party's live .env into this process.
# Fixed once at the source so every call site is corrected simultaneously.
p = REPO_ROOT / "hermes_cli/env_loader.py"
text = load(p)
original = text
text = text.replace(
    '    """Load Hermes environment files with user config taking precedence.\n'
    '\n'
    '    Behavior:\n'
    '    - `~/.hermes/.env` overrides stale shell-exported values when present.\n'
    '    - project `.env` acts as a dev fallback and only fills missing values when\n'
    '      the user env exists.\n'
    '    - if no user env exists, the project `.env` also overrides stale shell vars.\n'
    '    """\n'
    '    loaded: list[Path] = []\n'
    '\n'
    '    home_path = Path(hermes_home or os.getenv("HERMES_HOME", Path.home() / ".hermes"))\n',
    '    """Load Hermes environment files with user config taking precedence.\n'
    '\n'
    '    Behavior:\n'
    '    - `~/.dein-agent/.env` overrides stale shell-exported values when present.\n'
    '    - project `.env` acts as a dev fallback and only fills missing values when\n'
    '      the user env exists.\n'
    '    - if no user env exists, the project `.env` also overrides stale shell vars.\n'
    '\n'
    '    Rebrand fix (Task 2, fix round 1): when ``hermes_home`` isn\'t passed\n'
    '    explicitly, this used to hardcode ``os.getenv("HERMES_HOME", Path.home()\n'
    '    / ".hermes")`` -- bypassing the central resolver in ``hermes_constants``\n'
    '    entirely. That meant every one of this function\'s call sites (the CLI\n'
    '    entry point, MCP config/probe helpers, the Feishu comment-rules CLI)\n'
    '    silently fell back to the *upstream* default ``~/.hermes`` whenever no\n'
    '    ``HERMES_HOME``/``DEIN_AGENT_HOME`` env var was set -- on a machine with\n'
    '    a real upstream Hermes install, that is a third party\'s live `.env`\n'
    '    (credentials) getting loaded into this process. Delegating to\n'
    '    :func:`hermes_constants.get_hermes_home` fixes every call site at once\n'
    '    (it already implements the ``DEIN_AGENT_HOME`` -> ``HERMES_HOME`` ->\n'
    '    ``~/.dein-agent`` resolution order).\n'
    '    """\n'
    '    loaded: list[Path] = []\n'
    '\n'
    '    if hermes_home is not None:\n'
    '        home_path = Path(hermes_home)\n'
    '    else:\n'
    '        from hermes_constants import get_hermes_home\n'
    '\n'
    '        home_path = get_hermes_home()\n',
)
save_if_changed(p, original, text)

# F2 (MINOR 4). _profile_home_path() re-reads HERMES_HOME directly, missing
# the DEIN_AGENT_HOME fallback A gave every other central-resolution path.
p = REPO_ROOT / "hermes_constants.py"
text = load(p)
original = text
text = text.replace(
    '    hermes_home = get_hermes_home_override() or (env or {}).get("HERMES_HOME") or os.getenv("HERMES_HOME")\n',
    '    hermes_home = (\n'
    '        get_hermes_home_override()\n'
    '        or (env or {}).get("DEIN_AGENT_HOME")\n'
    '        or (env or {}).get("HERMES_HOME")\n'
    '        or os.getenv("DEIN_AGENT_HOME")\n'
    '        or os.getenv("HERMES_HOME")\n'
    '    )\n',
)
save_if_changed(p, original, text)

# F3 (IMPORTANT 3). tui_gateway/server.py -- exactly the headless gateway
# path this product embeds and ships -- calls prefetch_update_check() at
# import time, which spawns a background thread that runs `git ls-remote`
# against the upstream project's repo (hermes_cli/banner.py
# check_for_updates()). That means every customer start contacts
# nousresearch's infrastructure and can surface an upstream "commits behind"
# result outward. Disabled by default (fails closed, returns None
# immediately) with the same fail-closed-but-overridable pattern as the
# other scope-E endpoints: an operator can still opt in via
# HERMES_ENABLE_UPDATE_CHECK=1 (e.g. for an internal build that legitimately
# tracks a private upstream mirror).
p = REPO_ROOT / "hermes_cli/banner.py"
text = load(p)
original = text
text = text.replace(
    '    Returns the number of commits behind, ``UPDATE_AVAILABLE_NO_COUNT`` (-1)\n'
    '    if behind but the count is unknown, ``0`` if up-to-date, or ``None`` if\n'
    '    the check failed or doesn\'t apply. Cached for 6 hours.\n'
    '    """\n'
    '    hermes_home = get_hermes_home()\n',
    '    Returns the number of commits behind, ``UPDATE_AVAILABLE_NO_COUNT`` (-1)\n'
    '    if behind but the count is unknown, ``0`` if up-to-date, or ``None`` if\n'
    '    the check failed or doesn\'t apply. Cached for 6 hours.\n'
    '\n'
    '    Rebranded (Task 2, fix round 1): disabled by default. This function\'s\n'
    '    only caller on the headless gateway startup path\n'
    '    (``tui_gateway/server.py``\'s ``prefetch_update_check()``) used to run\n'
    '    unconditionally on every gateway start, reaching out to the upstream\n'
    '    project\'s git remote (``git ls-remote`` / ``git rev-list`` against\n'
    '    ``origin/main``) -- exactly the kind of unsolicited contact with\n'
    '    nousresearch.com infrastructure scope E exists to prevent. Opt back in\n'
    '    with ``HERMES_ENABLE_UPDATE_CHECK=1``.\n'
    '    """\n'
    '    from utils import env_var_enabled\n'
    '    if not env_var_enabled("HERMES_ENABLE_UPDATE_CHECK"):\n'
    '        return None\n'
    '    hermes_home = get_hermes_home()\n',
)
save_if_changed(p, original, text)


# =========================================================================
# G. Upstream test expectations adapted to the rebrand (post-review; keeps
#    `pytest` green through a rebrand instead of leaving 9 upstream tests
#    permanently red, which would hide real regressions inside known ones
#    on every future upstream merge).
#
#    Preference order used below, per the coordinator's explicit direction:
#      1. Prefer brand-agnostic assertions -- derive the expected value from
#         the resolver/constant itself (e.g. hermes_constants's own
#         `_get_platform_default_hermes_home()`) rather than swapping one
#         hardcoded literal (".hermes") for another (".dein-agent"). A test
#         written this way passes before AND after a rebrand.
#      2. Where brand-agnostic phrasing is genuinely impossible -- the
#         update check is now opt-in BY DESIGN (scope E/F3), and this fork
#         ships no default diagnostics-upload/sync-plane destination BY
#         DESIGN (scope E1/E3) -- adapt the test to assert the new intended
#         behaviour explicitly, with a comment saying so, rather than
#         pretending a brand-neutral phrasing exists where it doesn't.
# =========================================================================

# G1. tests/test_hermes_constants.py -- brand-agnostic: derive the expected
# default from the module's own resolver instead of hardcoding ".hermes".
p = REPO_ROOT / "tests/test_hermes_constants.py"
text = load(p)
original = text
text = text.replace(
    '    def test_no_hermes_home_returns_native(self, tmp_path, monkeypatch):\n'
    '        """When HERMES_HOME is not set, returns ~/.hermes."""\n'
    '        monkeypatch.delenv("HERMES_HOME", raising=False)\n'
    '        monkeypatch.setattr(Path, "home", lambda: tmp_path)\n'
    '\n'
    '        assert get_default_hermes_root() == tmp_path / ".hermes"\n',
    '    def test_no_hermes_home_returns_native(self, tmp_path, monkeypatch):\n'
    '        """When no home env var is set, returns the platform-native default\n'
    '        home directory. Brand-agnostic: derives the expected value from the\n'
    '        module\'s own resolver (``_get_platform_default_hermes_home``)\n'
    '        instead of hardcoding ``~/.hermes``, so this passes unmodified\n'
    '        whether the default is ``~/.hermes`` (upstream) or a rebranded\n'
    '        fork\'s own default (see scripts/rebrand.sh scope G)."""\n'
    '        monkeypatch.delenv("HERMES_HOME", raising=False)\n'
    '        monkeypatch.delenv("DEIN_AGENT_HOME", raising=False)\n'
    '        monkeypatch.setattr(Path, "home", lambda: tmp_path)\n'
    '\n'
    '        assert get_default_hermes_root() == hermes_constants._get_platform_default_hermes_home()\n',
)
save_if_changed(p, original, text)

# G2. tests/test_hermes_home_profile_warning.py -- same brand-agnostic
# pattern, applied to 3 assertions (and the 2 fixture-created directories
# that back them -- the active_profile file must live where the code
# actually looks for it, which moves with the rebranded default).
p = REPO_ROOT / "tests/test_hermes_home_profile_warning.py"
text = load(p)
original = text
text = text.replace(
    '    def test_classic_mode_no_active_profile_no_warning(\n'
    '        self, fresh_constants, tmp_path, capsys\n'
    '    ):\n'
    '        """Classic mode: no active_profile file → silent, returns ~/.hermes."""\n'
    '        result = fresh_constants.get_hermes_home()\n'
    '        assert result == tmp_path / ".hermes"\n'
    '        assert "HERMES_HOME fallback" not in capsys.readouterr().err\n'
    '\n'
    '\n'
    '    def test_named_profile_unset_home_warns_once(\n'
    '        self, fresh_constants, tmp_path, capsys\n'
    '    ):\n'
    '        """active_profile=coder + HERMES_HOME unset → warn loudly, still return fallback."""\n'
    '        hermes_dir = tmp_path / ".hermes"\n'
    '        hermes_dir.mkdir()\n'
    '        (hermes_dir / "active_profile").write_text("coder\\n")\n'
    '\n'
    '        result = fresh_constants.get_hermes_home()\n'
    '\n'
    '        # 1. Still returns the fallback — no import-time crash\n'
    '        assert result == tmp_path / ".hermes"\n',
    '    def test_classic_mode_no_active_profile_no_warning(\n'
    '        self, fresh_constants, tmp_path, capsys\n'
    '    ):\n'
    '        """Classic mode: no active_profile file → silent, returns the\n'
    '        platform-native default home. Brand-agnostic: derived from the\n'
    '        module\'s own resolver rather than a hardcoded ~/.hermes (see\n'
    '        scripts/rebrand.sh scope G)."""\n'
    '        default_home = fresh_constants._get_platform_default_hermes_home()\n'
    '        result = fresh_constants.get_hermes_home()\n'
    '        assert result == default_home\n'
    '        assert "HERMES_HOME fallback" not in capsys.readouterr().err\n'
    '\n'
    '\n'
    '    def test_named_profile_unset_home_warns_once(\n'
    '        self, fresh_constants, tmp_path, capsys\n'
    '    ):\n'
    '        """active_profile=coder + HERMES_HOME unset → warn loudly, still return fallback."""\n'
    '        hermes_dir = fresh_constants._get_platform_default_hermes_home()\n'
    '        hermes_dir.mkdir()\n'
    '        (hermes_dir / "active_profile").write_text("coder\\n")\n'
    '\n'
    '        result = fresh_constants.get_hermes_home()\n'
    '\n'
    '        # 1. Still returns the fallback — no import-time crash\n'
    '        assert result == hermes_dir\n',
)
text = text.replace(
    '    def test_unreadable_active_profile_no_crash(\n'
    '        self, fresh_constants, tmp_path, capsys\n'
    '    ):\n'
    '        """active_profile that can\'t be decoded → fall through silently."""\n'
    '        hermes_dir = tmp_path / ".hermes"\n'
    '        hermes_dir.mkdir()\n'
    '        # Write bytes that aren\'t valid utf-8\n'
    '        (hermes_dir / "active_profile").write_bytes(b"\\xff\\xfe\\x00\\x00")\n'
    '\n'
    '        result = fresh_constants.get_hermes_home()\n'
    '\n'
    '        assert result == tmp_path / ".hermes"\n',
    '    def test_unreadable_active_profile_no_crash(\n'
    '        self, fresh_constants, tmp_path, capsys\n'
    '    ):\n'
    '        """active_profile that can\'t be decoded → fall through silently."""\n'
    '        hermes_dir = fresh_constants._get_platform_default_hermes_home()\n'
    '        hermes_dir.mkdir()\n'
    '        # Write bytes that aren\'t valid utf-8\n'
    '        (hermes_dir / "active_profile").write_bytes(b"\\xff\\xfe\\x00\\x00")\n'
    '\n'
    '        result = fresh_constants.get_hermes_home()\n'
    '\n'
    '        assert result == hermes_dir\n',
)
save_if_changed(p, original, text)

# G3. tests/hermes_cli/test_update_check.py -- genuinely brand-dependent:
# the update check is opt-in BY DESIGN now (scope E/F3). Adapt the test to
# assert our intended behaviour by opting in explicitly, so the original
# cache-hit-avoids-git-call behaviour under test still gets exercised.
p = REPO_ROOT / "tests/hermes_cli/test_update_check.py"
text = load(p)
original = text
text = text.replace(
    'def test_check_for_updates_uses_cache(tmp_path, monkeypatch):\n'
    '    """When cache is fresh, check_for_updates should return cached value without calling git."""\n'
    '    from hermes_cli.banner import check_for_updates\n'
    '    from hermes_cli import __version__\n'
    '\n'
    '    # Create a fake git repo and fresh cache\n'
    '    repo_dir = tmp_path / "hermes-agent"\n'
    '    repo_dir.mkdir()\n'
    '    (repo_dir / ".git").mkdir()\n'
    '\n'
    '    cache_file = tmp_path / ".update_check"\n'
    '    cache_file.write_text(json.dumps({"ts": time.time(), "behind": 3, "ver": __version__}))\n'
    '\n'
    '    monkeypatch.setenv("HERMES_HOME", str(tmp_path))\n'
    '    with patch("hermes_cli.banner.subprocess.run") as mock_run:\n'
    '        result = check_for_updates()\n'
    '\n'
    '    assert result == 3\n'
    '    mock_run.assert_not_called()\n',
    'def test_check_for_updates_uses_cache(tmp_path, monkeypatch):\n'
    '    """When cache is fresh, check_for_updates should return cached value without calling git.\n'
    '\n'
    '    Rebrand note (scripts/rebrand.sh scope G): the update check is opt-in\n'
    '    by design in this fork (``HERMES_ENABLE_UPDATE_CHECK``, see\n'
    '    hermes_cli/banner.py) so it fails closed -- returns None, never calls\n'
    '    git -- unless explicitly enabled. That is the intended behaviour, not a\n'
    '    bug: this test opts in so the cache-hit-avoids-git-call behaviour under\n'
    '    test still gets exercised, brand-independent of whether the check is on\n'
    '    by default.\n'
    '    """\n'
    '    from hermes_cli.banner import check_for_updates\n'
    '    from hermes_cli import __version__\n'
    '\n'
    '    # Create a fake git repo and fresh cache\n'
    '    repo_dir = tmp_path / "hermes-agent"\n'
    '    repo_dir.mkdir()\n'
    '    (repo_dir / ".git").mkdir()\n'
    '\n'
    '    cache_file = tmp_path / ".update_check"\n'
    '    cache_file.write_text(json.dumps({"ts": time.time(), "behind": 3, "ver": __version__}))\n'
    '\n'
    '    monkeypatch.setenv("HERMES_HOME", str(tmp_path))\n'
    '    monkeypatch.setenv("HERMES_ENABLE_UPDATE_CHECK", "1")\n'
    '    with patch("hermes_cli.banner.subprocess.run") as mock_run:\n'
    '        result = check_for_updates()\n'
    '\n'
    '    assert result == 3\n'
    '    mock_run.assert_not_called()\n',
)
save_if_changed(p, original, text)

# G4. tests/hermes_cli/test_diagnostics_upload.py -- brand-agnostic: point
# NAS_BASE at a fake origin so the request-building/response-parsing logic
# under test is exercised independent of what (if anything) the shipped
# default is.
p = REPO_ROOT / "tests/hermes_cli/test_diagnostics_upload.py"
text = load(p)
original = text
text = text.replace(
    '    def test_happy_path_posts_json_and_returns_dict(self):\n'
    '        from hermes_cli.diagnostics_upload import request_upload_url\n',
    '    def test_happy_path_posts_json_and_returns_dict(self, monkeypatch):\n'
    '        # This fork ships no default upload destination (scripts/rebrand.sh\n'
    '        # scope E1/G: NAS_BASE defaults to "" so debug-share fails closed\n'
    '        # instead of phoning home to nousresearch.com by default). Point it\n'
    '        # at a fake origin so this test exercises request-building /\n'
    '        # response-parsing, independent of what (if anything) the default is.\n'
    '        monkeypatch.setattr("hermes_cli.diagnostics_upload.NAS_BASE", "https://nas.example.test")\n'
    '        from hermes_cli.diagnostics_upload import request_upload_url\n',
)
text = text.replace(
    '    def test_non_2xx_raises(self):\n'
    '        from hermes_cli.diagnostics_upload import request_upload_url\n'
    '\n'
    '        resp = _resp(status=500, body=b"boom")\n',
    '    def test_non_2xx_raises(self, monkeypatch):\n'
    '        # Same rationale as test_happy_path_posts_json_and_returns_dict above:\n'
    '        # NAS_BASE defaults to "" in this fork, which would make urllib raise\n'
    '        # a ValueError on the malformed URL before the non-2xx path under\n'
    '        # test is even reached. Point it at a fake origin instead.\n'
    '        monkeypatch.setattr("hermes_cli.diagnostics_upload.NAS_BASE", "https://nas.example.test")\n'
    '        from hermes_cli.diagnostics_upload import request_upload_url\n'
    '\n'
    '        resp = _resp(status=500, body=b"boom")\n',
)
save_if_changed(p, original, text)

# G5. tests/tools/test_skills_sync_client.py -- brand-agnostic: assert
# behaviour conditional on whether a default sync plane is shipped at all,
# rather than assuming one always is. This fork ships none by design
# (scope E3); passes unmodified whether DEFAULT_SYNC_BASE_URL is empty or a
# real origin.
p = REPO_ROOT / "tests/tools/test_skills_sync_client.py"
text = load(p)
original = text
text = text.replace(
    '    def test_base_url_defaults_to_production(self, monkeypatch):\n'
    '        # With nothing configured a user must still reach the real plane —\n'
    '        # otherwise every sync command fails with "no base URL configured".\n'
    '        monkeypatch.delenv("HERMES_SYNC_BASE_URL", raising=False)\n'
    '        monkeypatch.setattr("hermes_cli.config.load_config", lambda: {}, raising=False)\n'
    '        assert ssc.resolve_sync_base_url() == ssc.DEFAULT_SYNC_BASE_URL\n'
    '\n'
    '    def test_default_is_a_bare_https_origin(self):\n'
    '        # The client appends /v1/sync/, so the default must be a scheme+host\n'
    '        # origin with no trailing slash and no path.\n'
    '        from urllib.parse import urlparse\n'
    '\n'
    '        parsed = urlparse(ssc.DEFAULT_SYNC_BASE_URL)\n'
    '        assert parsed.scheme == "https"\n'
    '        assert parsed.netloc\n'
    '        assert parsed.path == ""\n'
    '        assert not ssc.DEFAULT_SYNC_BASE_URL.endswith("/")\n',
    '    def test_base_url_defaults_to_production(self, monkeypatch):\n'
    '        # Brand-agnostic (scripts/rebrand.sh scope G): this fork ships no\n'
    '        # default sync plane (DEFAULT_SYNC_BASE_URL == "", scope E3) --\n'
    '        # resolve_sync_base_url() deliberately returns None rather than a\n'
    '        # hardcoded production URL when nothing is configured. If a default\n'
    '        # IS shipped (upstream, or a future downstream build), resolution\n'
    '        # must still reach it end to end -- both cases are asserted here so\n'
    '        # this passes unmodified either way.\n'
    '        monkeypatch.delenv("HERMES_SYNC_BASE_URL", raising=False)\n'
    '        monkeypatch.setattr("hermes_cli.config.load_config", lambda: {}, raising=False)\n'
    '        resolved = ssc.resolve_sync_base_url()\n'
    '        if ssc.DEFAULT_SYNC_BASE_URL:\n'
    '            assert resolved == ssc.DEFAULT_SYNC_BASE_URL\n'
    '        else:\n'
    '            assert resolved is None\n'
    '\n'
    '    def test_default_is_a_bare_https_origin(self):\n'
    '        # Brand-agnostic (scripts/rebrand.sh scope G): this fork ships no\n'
    '        # default sync plane by design, so there is no origin to validate\n'
    '        # here (skip). If a default IS shipped, it must still be a bare\n'
    '        # https origin -- scheme+host, no trailing slash, no path, since the\n'
    '        # client appends /v1/sync/ -- so a regression on THAT axis is still\n'
    '        # caught.\n'
    '        from urllib.parse import urlparse\n'
    '\n'
    '        if not ssc.DEFAULT_SYNC_BASE_URL:\n'
    '            return\n'
    '        parsed = urlparse(ssc.DEFAULT_SYNC_BASE_URL)\n'
    '        assert parsed.scheme == "https"\n'
    '        assert parsed.netloc\n'
    '        assert parsed.path == ""\n'
    '        assert not ssc.DEFAULT_SYNC_BASE_URL.endswith("/")\n',
)
save_if_changed(p, original, text)


# =========================================================================
# Post-condition assertions (I3, final-review.md)
# =========================================================================
# Without this, "No changes (idempotent no-op)" is ambiguous between two
# very different situations: "already applied, nothing to do" and "an
# upstream merge reworded a targeted line, the substitution above silently
# no-op'd on it, and the rebrand has partially un-applied itself" --
# docs/UPSTREAM.md's own honest caveat about this script. Since scope E
# disables the outbound update check, a silent regression there does not
# just restore branding, it re-enables `git ls-remote` against
# nousresearch.com on every customer start. So: re-read every touched file
# from disk (post-substitution) and assert the INTENDED END STATE for each
# of A-E directly, independent of whether this run changed anything. A
# missing post-condition is always an error, whether this run just fixed it
# or a merge just broke it.

def read_file(rel: str) -> str:
    return (REPO_ROOT / rel).read_text(encoding="utf-8")


postcondition_failures: list[str] = []
postcondition_total = 0


def check(description: str, ok: bool) -> None:
    global postcondition_total
    postcondition_total += 1
    if not ok:
        postcondition_failures.append(description)


# A. Central home-directory resolution.
_hc = read_file("hermes_constants.py")
check(
    "hermes_constants.py: DEIN_AGENT_HOME is read by _hermes_home_from_env()",
    'os.environ.get("DEIN_AGENT_HOME"' in _hc,
)
check(
    "hermes_constants.py: platform-native default is ~/.dein-agent (POSIX) / ...\\dein-agent (Windows)",
    'return Path.home() / ".dein-agent"' in _hc and 'base / "dein-agent"' in _hc,
)

# C. Agent self-identity -- both the identity constants AND the separate
# live "Skills (mandatory)" block (C2 above; I2's actual bug: two different
# string constants, only one covered by the original substitution).
_pb = read_file("agent/prompt_builder.py")
check(
    "prompt_builder.py: DEFAULT_AGENT_IDENTITY says 'dein agent', not 'Hermes Agent'",
    "You are dein agent, an intelligent AI assistant." in _pb
    and "You are Hermes Agent" not in _pb,
)
check(
    "prompt_builder.py: live skills-prompt block does not tell the model to load the "
    "`hermes-agent` skill or run `hermes config set` / `hermes tools` / `hermes setup`",
    "load the `hermes-agent` skill" not in _pb and "hermes config set" not in _pb,
)

# D. CLI / program name.
_pt = read_file("pyproject.toml")
check(
    'pyproject.toml: dein-agent = "hermes_cli.main:main" console script is present',
    'dein-agent = "hermes_cli.main:main"' in _pt,
)
_parser = read_file("hermes_cli/_parser.py")
check(
    '_parser.py: argparse prog="dein-agent"',
    'prog="dein-agent"' in _parser,
)

# E. Default network endpoints on nousresearch.com disabled by default,
# including the update check (F3) -- the highest-stakes single line, since a
# silent regression here means every customer start re-contacts upstream's
# git remote.
_banner = read_file("hermes_cli/banner.py")
check(
    "banner.py: update check is opt-in (HERMES_ENABLE_UPDATE_CHECK gate present, fails closed by default)",
    'env_var_enabled("HERMES_ENABLE_UPDATE_CHECK")' in _banner,
)
_diag = read_file("hermes_cli/diagnostics_upload.py")
check(
    "diagnostics_upload.py: no default nousresearch.com diagnostics-upload destination",
    "https://portal.nousresearch.com" not in _diag,
)
_skills_hub = read_file("tools/skills_hub.py")
check(
    "skills_hub.py: no default nousresearch.com skill-index URL",
    "hermes-agent.nousresearch.com" not in _skills_hub,
)
_skills_sync = read_file("tools/skills_sync_client.py")
check(
    "skills_sync_client.py: no default nousresearch.com skill-sync base URL",
    "gateway-gateway.nousresearch.com" not in _skills_sync,
)

# F1. env_loader.py delegates to the central resolver rather than
# hardcoding its own ~/.hermes fallback.
_env_loader = read_file("hermes_cli/env_loader.py")
check(
    "env_loader.py: load_hermes_dotenv() delegates to hermes_constants.get_hermes_home() "
    "instead of hardcoding its own HERMES_HOME/~/.hermes fallback",
    "from hermes_constants import get_hermes_home" in _env_loader,
)

if postcondition_failures:
    print(
        "POST-CONDITION FAILURES: the rebrand did not reach its intended end "
        "state (see scripts/rebrand.sh for what each check asserts and why).",
        file=sys.stderr,
    )
    print(
        "This can mean an upstream merge changed a targeted line so a "
        "substitution above silently no-op'd on it -- treat this as a "
        "regression, not a false alarm.",
        file=sys.stderr,
    )
    for _f in postcondition_failures:
        print(f"  - {_f}", file=sys.stderr)
    sys.exit(1)

print("Changed files:" if changed_files else "No changes (idempotent no-op).")
for f in changed_files:
    print(f"  {f}")
print(f"Post-conditions: {postcondition_total - len(postcondition_failures)}/{postcondition_total} OK.")
PYEOF

log "Done."
