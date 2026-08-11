import os from "node:os";
import path from "node:path";

/**
 * Resolved, ready-to-spawn configuration for one `execute()` call.
 *
 * Every field can be overridden per-conversation via `ctx.config`
 * (Cabinet's `adapterConfig`), falling back to environment variables, then
 * to hard defaults. `repoRoot` has no safe default — a plugin loaded into
 * an arbitrary Cabinet install cannot guess where the dein-agent checkout
 * lives, so it must be supplied explicitly.
 */
export interface ResolvedRuntimeConfig {
  pythonBin: string;
  repoRoot: string;
  homeDir: string;
  readyTimeoutMs: number;
  turnTimeoutMs: number;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

function readString(
  config: Record<string, unknown> | undefined,
  key: string
): string | undefined {
  const value = config?.[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function readNumber(
  config: Record<string, unknown> | undefined,
  key: string
): number | undefined {
  const value = config?.[key];
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

const DEFAULT_READY_TIMEOUT_MS = 20_000;
const DEFAULT_TURN_TIMEOUT_MS = 300_000;

/**
 * Resolve everything needed to spawn the core, or throw a `ConfigError`
 * with a message a non-technical user can act on.
 *
 * `ctx.timeoutMs`, when Cabinet supplies it, wins over both the config
 * value and the built-in default for the overall turn budget.
 */
export function resolveRuntimeConfig(
  config: Record<string, unknown> | undefined,
  ctxTimeoutMs: number | undefined
): ResolvedRuntimeConfig {
  const repoRoot =
    readString(config, "repoRoot") ||
    (process.env.DEIN_AGENT_REPO_ROOT?.trim() || undefined);
  if (!repoRoot) {
    throw new ConfigError(
      "dein agent adapter is missing 'repoRoot': set adapterConfig.repoRoot (or the " +
        "DEIN_AGENT_REPO_ROOT environment variable) to the absolute path of the dein-agent " +
        "checkout that contains the tui_gateway package."
    );
  }

  const pythonBin =
    readString(config, "pythonBin") ||
    (process.env.DEIN_AGENT_PYTHON?.trim() || undefined) ||
    path.join(repoRoot, ".venv", "bin", "python");

  // Isolation is a hard safety requirement (never touch the operator's real
  // ~/.hermes): default to the rebranded fork's own home, never the legacy
  // ~/.hermes path, and never silently fall back to an ambient env var that
  // some other part of the host environment might have pointed at ~/.hermes.
  //
  // Precedence, deliberately: an explicit `adapterConfig.homeDir` wins
  // outright (the operator/Cabinet made a deliberate choice). Next,
  // `DEIN_AGENT_HOME` — our own fork's env var, safe to honor because
  // nothing upstream sets it. `HERMES_HOME` is INTENTIONALLY NOT consulted
  // here: it is the upstream core's own env var (default `~/.hermes`,
  // documented in tui_gateway/server.py and read throughout the Python
  // core), and Cabinet's ambient process environment is out of this
  // package's control — if `HERMES_HOME` happened to be set there (e.g. the
  // operator's own shell/session env), reading it here would silently point
  // the adapter at the operator's real, live installation. The only place
  // `HERMES_HOME` is allowed to appear is as an output of this resolution
  // (see gateway-client.ts), pinned to `homeDir` for the child process to
  // consume, never as an input controlling what `homeDir` becomes. Falling
  // back straight to the hard default keeps that one-way flow intact.
  const homeDir =
    readString(config, "homeDir") ||
    (process.env.DEIN_AGENT_HOME?.trim() || undefined) ||
    path.join(os.homedir(), ".dein-agent");

  return {
    pythonBin,
    repoRoot,
    homeDir,
    readyTimeoutMs: readNumber(config, "readyTimeoutMs") ?? DEFAULT_READY_TIMEOUT_MS,
    turnTimeoutMs: ctxTimeoutMs ?? readNumber(config, "turnTimeoutMs") ?? DEFAULT_TURN_TIMEOUT_MS,
  };
}
