import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { ConfigError, resolveRuntimeConfig } from "../src/config.js";

/**
 * Pins the homeDir-resolution precedence that is this package's hard safety
 * requirement: the adapter must never resolve to the operator's real
 * `~/.hermes` just because the ambient process environment happens to have
 * `HERMES_HOME` set (that variable belongs to the upstream Python core, not
 * to this adapter's own configuration surface — see config.ts's comment on
 * `homeDir` for the full rationale). Each test saves and restores the real
 * env vars so this suite cannot leak state into other tests or the outer
 * shell environment.
 */
function withEnv(
  overrides: Record<string, string | undefined>,
  fn: () => void
): void {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(overrides)) {
    saved[key] = process.env[key];
  }
  try {
    for (const [key, value] of Object.entries(overrides)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fn();
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

const REPO_ROOT = "/tmp/fake-dein-agent-repo";

test("homeDir: an explicit adapterConfig.homeDir wins over every env var", () => {
  withEnv(
    {
      HERMES_HOME: "/Users/operator/.hermes",
      DEIN_AGENT_HOME: "/some/other/path",
    },
    () => {
      const resolved = resolveRuntimeConfig(
        { repoRoot: REPO_ROOT, homeDir: "/explicit/safe/home" },
        undefined
      );
      assert.equal(resolved.homeDir, "/explicit/safe/home");
    }
  );
});

test("homeDir: DEIN_AGENT_HOME env var is honored when no explicit config is given", () => {
  withEnv({ HERMES_HOME: "/Users/operator/.hermes", DEIN_AGENT_HOME: "/fork/home" }, () => {
    const resolved = resolveRuntimeConfig({ repoRoot: REPO_ROOT }, undefined);
    assert.equal(resolved.homeDir, "/fork/home");
  });
});

test("homeDir: CRITICAL — ambient HERMES_HOME is NEVER consulted, even when it is the only env var set", () => {
  withEnv({ HERMES_HOME: "/Users/operator/.hermes", DEIN_AGENT_HOME: undefined }, () => {
    const resolved = resolveRuntimeConfig({ repoRoot: REPO_ROOT }, undefined);
    assert.notEqual(resolved.homeDir, "/Users/operator/.hermes");
    assert.equal(resolved.homeDir, path.join(os.homedir(), ".dein-agent"));
  });
});

test("homeDir: falls back to the fork's own hard default when nothing else is set", () => {
  withEnv({ HERMES_HOME: undefined, DEIN_AGENT_HOME: undefined }, () => {
    const resolved = resolveRuntimeConfig({ repoRoot: REPO_ROOT }, undefined);
    assert.equal(resolved.homeDir, path.join(os.homedir(), ".dein-agent"));
  });
});

test("repoRoot: missing repoRoot throws a ConfigError with an actionable message", () => {
  withEnv({ DEIN_AGENT_REPO_ROOT: undefined }, () => {
    assert.throws(() => resolveRuntimeConfig({}, undefined), ConfigError);
  });
});
