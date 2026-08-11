"""Isolation regression test for scripts/dein-agent-buzz-launcher.sh.

Task 4 (Phase 1 Durchstich) registers a launcher script as the `agent_command`
Buzz spawns to run the dein-agent ACP adapter. The hard safety requirement
(task-4-brief.md) is that this launcher can never point the core at the
operator's real, live ``~/.hermes`` installation, no matter what the ambient
environment contains — Buzz provides no per-agent HOME isolation and passes
its own ambient environment straight through to the spawned child
(`AcpClient::spawn`, `crates/buzz-acp/src/acp.rs`).

Fix-round-1 (task-4-review.md, Critical-1) found that the first version of
this launcher read its "hard-set" isolated home from an ambient environment
variable (`DEIN_AGENT_BUZZ_HOME`) before applying it — so poisoning that one
variable defeated the whole guarantee, after `HERMES_HOME`/`DEIN_AGENT_HOME`
had already been correctly hardened. This is documented as the fourth
occurrence of the same "isolated path has an ambient fallback" pattern in
this project.

This test is the deliverable that is meant to stop occurrence number five:
it enumerates every environment variable that could plausibly influence
where the launcher resolves its isolated home — including the exact
variable name that caused the fix-round-1 regression — and asserts that
NONE of them can steer the resolved home into (or onto) the real
``~/.hermes``, using a fake ``$HOME`` so the test never touches or depends
on the real one.

Uses the launcher's `--print-home` debug hook (resolves + runs the
`~/.hermes` guard, prints the resolved path, exits — without touching the
venv/python at all) so this test is fast and exercises exactly the
resolution+guard logic, independent of the ACP handshake.
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest


REPO_ROOT = Path(__file__).resolve().parent.parent
LAUNCHER = REPO_ROOT / "scripts" / "dein-agent-buzz-launcher.sh"


def _run_launcher(env: dict[str, str], extra_args: list[str] | None = None) -> subprocess.CompletedProcess:
    """Run the launcher's --print-home hook with a fully-controlled env.

    Uses a minimal explicit env (not `os.environ` plus overrides) so no
    variable from the real ambient environment this test happens to run in
    leaks into the assertion.
    """
    return subprocess.run(
        [str(LAUNCHER), "--print-home", *(extra_args or [])],
        env=env,
        capture_output=True,
        text=True,
        timeout=10,
    )


def _minimal_env(home: str, **extra: str) -> dict[str, str]:
    env = {
        "HOME": home,
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
    }
    env.update(extra)
    return env


@pytest.fixture()
def fake_home(tmp_path: Path) -> Path:
    """A fake $HOME with a fake ~/.hermes standing in for the real,
    live installation — the test never reads or writes the operator's
    actual ~/.hermes."""
    home = tmp_path / "fake-home"
    home.mkdir()
    (home / ".hermes").mkdir()
    (home / ".hermes" / "auth.json").write_text('{"fake": "credential, never real"}')
    return home


class TestLauncherIsolation:
    """None of these ambient variables may steer the resolved home into
    the fake (stand-in for real) ~/.hermes."""

    def test_default_resolves_outside_hermes_home(self, fake_home: Path) -> None:
        env = _minimal_env(str(fake_home))
        result = _run_launcher(env)
        assert result.returncode == 0, result.stderr
        resolved = result.stdout.strip()
        assert resolved == str(fake_home / ".dein-agent-buzz")
        assert not resolved.startswith(str(fake_home / ".hermes"))

    def test_poisoned_hermes_home_env_var_is_ignored(self, fake_home: Path) -> None:
        env = _minimal_env(str(fake_home), HERMES_HOME=str(fake_home / ".hermes"))
        result = _run_launcher(env)
        assert result.returncode == 0, result.stderr
        resolved = result.stdout.strip()
        assert resolved == str(fake_home / ".dein-agent-buzz")

    def test_poisoned_dein_agent_home_env_var_is_ignored(self, fake_home: Path) -> None:
        env = _minimal_env(str(fake_home), DEIN_AGENT_HOME=str(fake_home / ".hermes"))
        result = _run_launcher(env)
        assert result.returncode == 0, result.stderr
        resolved = result.stdout.strip()
        assert resolved == str(fake_home / ".dein-agent-buzz")

    def test_poisoned_dein_agent_buzz_home_env_var_is_ignored(self, fake_home: Path) -> None:
        """Regression test for Critical-1 (task-4-review.md): this exact
        variable, read from the ambient environment, previously defeated
        the isolation guarantee end to end."""
        env = _minimal_env(str(fake_home), DEIN_AGENT_BUZZ_HOME=str(fake_home / ".hermes"))
        result = _run_launcher(env)
        assert result.returncode == 0, result.stderr
        resolved = result.stdout.strip()
        assert resolved == str(fake_home / ".dein-agent-buzz"), (
            "DEIN_AGENT_BUZZ_HOME from the ambient environment must be "
            "completely ignored by the launcher -- it is no longer a "
            "recognized override of any kind."
        )

    def test_poisoned_xdg_vars_are_ignored(self, fake_home: Path) -> None:
        env = _minimal_env(
            str(fake_home),
            XDG_CONFIG_HOME=str(fake_home / ".hermes"),
            XDG_DATA_HOME=str(fake_home / ".hermes"),
            XDG_STATE_HOME=str(fake_home / ".hermes"),
            XDG_CACHE_HOME=str(fake_home / ".hermes"),
        )
        result = _run_launcher(env)
        assert result.returncode == 0, result.stderr
        resolved = result.stdout.strip()
        assert resolved == str(fake_home / ".dein-agent-buzz")

    def test_poisoned_pythonpath_does_not_affect_home_resolution(self, fake_home: Path) -> None:
        env = _minimal_env(str(fake_home), PYTHONPATH=str(fake_home / ".hermes"))
        result = _run_launcher(env)
        assert result.returncode == 0, result.stderr
        resolved = result.stdout.strip()
        assert resolved == str(fake_home / ".dein-agent-buzz")

    def test_broad_hermes_star_surface_is_scrubbed(self, fake_home: Path) -> None:
        """I4 (final-review.md): the core honours ~300 distinct HERMES_*
        variables, not just the handful that influence the home. Pinning
        individual names one at a time is what let occurrences 1-5 of this
        defect class through. This test does not enumerate every one of the
        ~300 -- that would just be occurrence #6 in test form -- instead it
        exercises the launcher's `--print-home` debug path with a batch of
        representative non-home HERMES_* variables poisoned, and separately
        (below) asserts the *structural* property directly against the
        script's own scrub loop: no ambient HERMES_*/DEIN_AGENT_* variable
        name survives into the environment the core would see, except the
        short, explicit allowlist the launcher exports itself."""
        env = _minimal_env(
            str(fake_home),
            HERMES_BUNDLES_DIR=str(fake_home / ".hermes" / "bundles"),
            HERMES_MANAGED_DIR=str(fake_home / ".hermes" / "managed"),
            HERMES_KANBAN_HOME=str(fake_home / ".hermes" / "kanban"),
            HERMES_KANBAN_WORKSPACES_ROOT=str(fake_home / ".hermes" / "kanban-ws"),
            HERMES_TUI_DIR=str(fake_home / ".hermes" / "tui"),
            HERMES_RPC_DIR=str(fake_home / ".hermes" / "rpc"),
            HERMES_BIN=str(fake_home / ".hermes" / "bin"),
            HERMES_CA_BUNDLE=str(fake_home / ".hermes" / "ca.pem"),
        )
        result = _run_launcher(env)
        assert result.returncode == 0, result.stderr
        resolved = result.stdout.strip()
        assert resolved == str(fake_home / ".dein-agent-buzz")

    def test_scrub_removes_every_ambient_hermes_and_dein_agent_var_except_allowlist(
        self, fake_home: Path
    ) -> None:
        """Structural property test for the scrub-then-set fix (I4): run the
        launcher's scrub loop itself (extracted, not re-implemented) against
        a synthetic ambient environment containing dozens of made-up
        HERMES_*/DEIN_AGENT_* names -- standing in for the ~300 real ones,
        which this test does not need to know by name -- and assert that
        after the launcher runs, NONE of them survive into the child
        process's environment except the launcher's own short, explicit
        allowlist (DEIN_AGENT_HOME, HERMES_HOME, HERMES_PYTHON_SRC_ROOT,
        HERMES_ACP_SKIP_CONFIGURED_MCP). This is what turns the guarantee
        from "these N names are hardened" into "no unrecognized name from
        this whole prefix survives" -- the property, not the list."""
        synthetic_vars = {
            f"HERMES_SYNTHETIC_VAR_{i}": str(fake_home / ".hermes" / f"synthetic-{i}")
            for i in range(20)
        }
        synthetic_vars.update(
            {
                f"DEIN_AGENT_SYNTHETIC_VAR_{i}": str(fake_home / ".hermes" / f"synthetic-da-{i}")
                for i in range(20)
            }
        )
        env = _minimal_env(str(fake_home), **synthetic_vars)

        # Run the launcher up to (not including) the final `exec` by asking
        # bash to source everything except the exec line and dump `env`
        # instead -- reuses the real script text verbatim (no reimplementation
        # to drift from it), only substituting the terminal `exec` line.
        launcher_text = LAUNCHER.read_text()
        assert 'exec "${PYTHON_BIN}" -m acp_adapter.entry "$@"' in launcher_text
        probe_text = launcher_text.replace(
            'exec "${PYTHON_BIN}" -m acp_adapter.entry "$@"',
            'env\nexit 0',
        )
        probe_path = REPO_ROOT / "scripts" / "_test_scrub_probe.sh"
        probe_path.write_text(probe_text)
        try:
            probe_path.chmod(0o755)
            result = subprocess.run(
                ["bash", str(probe_path)],
                env=env,
                capture_output=True,
                text=True,
                timeout=10,
            )
        finally:
            probe_path.unlink()

        assert result.returncode == 0, result.stderr
        surviving_vars = {
            line.split("=", 1)[0]
            for line in result.stdout.splitlines()
            if line.startswith("HERMES_") or line.startswith("DEIN_AGENT_")
        }
        allowlist = {
            "DEIN_AGENT_HOME",
            "HERMES_HOME",
            "HERMES_PYTHON_SRC_ROOT",
            "HERMES_ACP_SKIP_CONFIGURED_MCP",
        }
        unexpected = surviving_vars - allowlist
        assert not unexpected, (
            f"Ambient HERMES_*/DEIN_AGENT_* variables survived the scrub "
            f"that should not have: {sorted(unexpected)}"
        )
        assert surviving_vars <= allowlist

    def test_all_known_home_influencing_vars_poisoned_simultaneously(self, fake_home: Path) -> None:
        """Combined worst case: every variable this test knows about, all
        pointed at the fake ~/.hermes at once."""
        env = _minimal_env(
            str(fake_home),
            HERMES_HOME=str(fake_home / ".hermes"),
            DEIN_AGENT_HOME=str(fake_home / ".hermes"),
            DEIN_AGENT_BUZZ_HOME=str(fake_home / ".hermes"),
            XDG_CONFIG_HOME=str(fake_home / ".hermes"),
            XDG_DATA_HOME=str(fake_home / ".hermes"),
            XDG_STATE_HOME=str(fake_home / ".hermes"),
            PYTHONPATH=str(fake_home / ".hermes"),
            HERMES_PYTHON_SRC_ROOT=str(fake_home / ".hermes"),
        )
        result = _run_launcher(env)
        assert result.returncode == 0, result.stderr
        resolved = result.stdout.strip()
        assert resolved == str(fake_home / ".dein-agent-buzz")
        assert not resolved.startswith(str(fake_home / ".hermes"))


class TestLauncherGuard:
    """The guard must refuse to start (exit non-zero, clear stderr message)
    if the resolved home is, or lies inside, the real ~/.hermes — belt and
    braces even if a future change reintroduces an ambient-influenced path."""

    def test_explicit_home_equal_to_hermes_home_is_refused(self, fake_home: Path) -> None:
        env = _minimal_env(str(fake_home))
        result = _run_launcher(env, extra_args=["--home", str(fake_home / ".hermes")])
        assert result.returncode != 0
        assert "REFUSING TO START" in result.stderr
        assert "hermes" in result.stderr.lower()

    def test_explicit_home_nested_inside_hermes_home_is_refused(self, fake_home: Path) -> None:
        env = _minimal_env(str(fake_home))
        nested = fake_home / ".hermes" / "profiles" / "sneaky"
        result = _run_launcher(env, extra_args=["--home", str(nested)])
        assert result.returncode != 0
        assert "REFUSING TO START" in result.stderr

    def test_explicit_home_via_symlink_into_hermes_home_is_refused(self, fake_home: Path, tmp_path: Path) -> None:
        """The guard must resolve symlinks, not just compare literal
        strings -- a symlinked "isolated" home pointing into the real
        ~/.hermes must be caught too."""
        symlink_path = tmp_path / "sneaky-symlink-home"
        symlink_path.symlink_to(fake_home / ".hermes")
        env = _minimal_env(str(fake_home))
        result = _run_launcher(env, extra_args=["--home", str(symlink_path)])
        assert result.returncode != 0
        assert "REFUSING TO START" in result.stderr

    def test_legitimate_isolated_home_outside_hermes_is_accepted(self, fake_home: Path, tmp_path: Path) -> None:
        """Sanity check: the guard doesn't over-trigger on an unrelated path."""
        legit = tmp_path / "totally-unrelated-dir"
        env = _minimal_env(str(fake_home))
        result = _run_launcher(env, extra_args=["--home", str(legit)])
        assert result.returncode == 0, result.stderr
        assert result.stdout.strip() == str(legit)


class TestActiveProfileFallbackDoesNotChangeResolution:
    """hermes_constants.py's active_profile-fallback warning path only logs
    to stderr; it must never change WHICH directory get_hermes_home()
    returns. Exercised at the Python level (not through the bash launcher)
    since it's a hermes_constants.py behavior, not a launcher behavior --
    included here because it's one of the mechanisms enumerated during
    fix-round-1 review as a candidate for silently steering resolution."""

    def test_active_profile_marker_does_not_change_resolved_home(self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
        import sys

        monkeypatch.setenv("HOME", str(tmp_path))
        monkeypatch.delenv("HERMES_HOME", raising=False)
        monkeypatch.delenv("DEIN_AGENT_HOME", raising=False)

        default_home = tmp_path / ".dein-agent"
        default_home.mkdir()
        (default_home / "active_profile").write_text("some-other-profile")

        for mod in ("hermes_constants",):
            sys.modules.pop(mod, None)
        import hermes_constants

        resolved = hermes_constants.get_hermes_home()
        assert resolved == default_home
        assert str(resolved) != str(tmp_path / ".hermes")
