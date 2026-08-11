import fs from "node:fs";
import path from "node:path";
import { ConfigError, resolveRuntimeConfig } from "./config.js";
import { classifyDeinAgentError } from "./error-classification.js";
import { GatewayClient, GatewayProcessError, type GatewayEvent } from "./gateway-client.js";
import { deinAgentSessionCodec } from "./session-codec.js";
import type {
  AdapterEnvironmentCheck,
  AdapterEnvironmentTestContext,
  AdapterEnvironmentTestResult,
  AdapterExecutionContext,
  AdapterExecutionResult,
  AgentExecutionAdapter,
} from "./types.js";

const ADAPTER_TYPE = "dein_agent_local";
const ADAPTER_NAME = "dein agent (local)";

// Short, best-effort budgets for calls that are not the main model turn
// itself — a slow/unavailable session.usage lookup must never turn a
// successful turn into a failed one.
const SESSION_RPC_TIMEOUT_MS = 15_000;
const USAGE_RPC_TIMEOUT_MS = 3_000;
const CLOSE_RPC_TIMEOUT_MS = 3_000;

function firstNonEmptyLine(text: string): string | null {
  return (
    text
      .split("\n")
      .map((line) => line.trim())
      .find(Boolean) || null
  );
}

/** Read the durable cross-process resume key (see session-codec.ts for why
 * this is NOT the same string as the core's live `session_id`). */
function readResumeIdCandidate(ctx: AdapterExecutionContext): string | null {
  const fromParams = ctx.sessionParams?.["resumeId"];
  if (typeof fromParams === "string" && fromParams.trim()) return fromParams.trim();
  if (typeof ctx.sessionId === "string" && ctx.sessionId.trim()) return ctx.sessionId.trim();
  return null;
}

interface TurnAccumulator {
  streamedText: string;
  finalText: string | null;
  status: string | null;
}

/**
 * Drive one prompt.submit → event-stream → message.complete cycle,
 * translating `message.delta` events into incremental `ctx.onLog("stdout",
 * ...)` calls exactly as they arrive (not buffered to the end) — this is
 * what makes streaming to Cabinet's live UI genuine rather than a single
 * end-of-turn dump.
 */
async function runTurn(
  client: GatewayClient,
  ctx: AdapterExecutionContext,
  sessionId: string,
  turnTimeoutMs: number
): Promise<TurnAccumulator> {
  const acc: TurnAccumulator = { streamedText: "", finalText: null, status: null };

  const donePromise = new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      unsubscribe();
      reject(
        new GatewayProcessError(
          `Turn timed out after ${turnTimeoutMs}ms waiting for message.complete.`,
          "request_timeout",
          { stderrTail: client.getStderrTail() }
        )
      );
    }, turnTimeoutMs);

    const handler = (evt: GatewayEvent) => {
      if (evt.type !== "message.start" && evt.type !== "message.delta" &&
          evt.type !== "message.complete" && evt.type !== "error") {
        return; // session.info, session.title, etc. — not relevant to a minimal turn
      }
      const payload = (evt.payload ?? {}) as Record<string, unknown>;

      if (evt.type === "message.delta") {
        const text = typeof payload.text === "string" ? payload.text : "";
        if (text) {
          acc.streamedText += text;
          void ctx.onLog("stdout", text);
        }
        return;
      }

      if (evt.type === "error") {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        unsubscribe();
        const message = typeof payload.message === "string" ? payload.message : "Gateway reported an error event.";
        reject(new GatewayProcessError(message, "rpc_error"));
        return;
      }

      if (evt.type === "message.complete") {
        acc.status = typeof payload.status === "string" ? payload.status : null;
        acc.finalText = typeof payload.text === "string" ? payload.text : null;
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        unsubscribe();
        resolve();
      }
    };

    const unsubscribe = client.onEvent(handler);
  });

  await client.request(
    "prompt.submit",
    { session_id: sessionId, text: ctx.prompt },
    SESSION_RPC_TIMEOUT_MS
  );

  await donePromise;
  return acc;
}

interface AcquiredSession {
  /** Live, in-process-only id: what `prompt.submit`/`session.usage`/
   * `session.close` must be called with in THIS child process. */
  liveSessionId: string;
  /** Durable, cross-process id: what a FUTURE turn's `session.resume` call
   * (in a brand-new process) must be given to find this conversation again.
   * Stable across resumes even though `liveSessionId` is re-minted each
   * time (see session-codec.ts). */
  resumeId: string;
  resumed: boolean;
}

async function acquireSession(
  client: GatewayClient,
  ctx: AdapterExecutionContext
): Promise<AcquiredSession> {
  const targetResumeId = readResumeIdCandidate(ctx);
  if (targetResumeId) {
    try {
      const res = await client.request(
        "session.resume",
        { session_id: targetResumeId },
        SESSION_RPC_TIMEOUT_MS
      );
      const liveSessionId = typeof res.session_id === "string" ? res.session_id : "";
      if (!liveSessionId) {
        throw new GatewayProcessError("session.resume did not return a session_id.", "rpc_error");
      }
      // `resumed` echoes back the durable key we resolved to (it can differ
      // from what we asked for if the core followed a compression-rotation
      // chain to a descendant session — see methods_session.py's
      // resolve_resume_session_id). Trust that over our own request value.
      const resumeId =
        (typeof res.resumed === "string" && res.resumed) || targetResumeId;
      return { liveSessionId, resumeId, resumed: true };
    } catch {
      // Resume handle no longer valid (state.db row aged out, or this is a
      // fresh HERMES_HOME/DEIN_AGENT_HOME that has never seen it). Fall
      // through to a brand-new session rather than failing the turn — this
      // mirrors claude-local.ts's philosophy of "best effort resume, never
      // hard-fail a turn just because resume didn't work." A future turn's
      // failure classification (`session_expired`) is what should tell
      // Cabinet's own runner to fall back to full-transcript replay.
    }
  }
  const res = await client.request("session.create", {}, SESSION_RPC_TIMEOUT_MS);
  const liveSessionId = typeof res.session_id === "string" ? res.session_id : "";
  const resumeId = typeof res.stored_session_id === "string" ? res.stored_session_id : "";
  if (!liveSessionId || !resumeId) {
    throw new GatewayProcessError(
      "session.create did not return both session_id and stored_session_id.",
      "rpc_error"
    );
  }
  return { liveSessionId, resumeId, resumed: false };
}

async function fetchUsageBestEffort(
  client: GatewayClient,
  sessionId: string
): Promise<{ inputTokens: number; outputTokens: number } | undefined> {
  try {
    const res = await client.request(
      "session.usage",
      { session_id: sessionId },
      USAGE_RPC_TIMEOUT_MS
    );
    const input = res.input;
    const output = res.output;
    if (typeof input === "number" && typeof output === "number") {
      return { inputTokens: input, outputTokens: output };
    }
  } catch {
    // Usage is a nice-to-have; never fail a successful turn over it.
  }
  return undefined;
}

async function fetchModelBestEffort(
  client: GatewayClient,
  sessionId: string
): Promise<string | null> {
  try {
    const res = await client.request(
      "session.usage",
      { session_id: sessionId },
      USAGE_RPC_TIMEOUT_MS
    );
    return typeof res.model === "string" && res.model ? res.model : null;
  } catch {
    return null;
  }
}

export function createAgentAdapter(): AgentExecutionAdapter {
  return {
    type: ADAPTER_TYPE,
    name: ADAPTER_NAME,
    description:
      "Runs the white-label dein agent Python core as a JSON-RPC-over-stdio child process " +
      "per turn (structured_cli), streaming assistant output back into Cabinet live.",
    executionEngine: "structured_cli",
    supportsDetachedRuns: true,
    supportsSessionResume: true,
    sessionCodec: deinAgentSessionCodec,

    classifyError(stderr, exitCode) {
      return classifyDeinAgentError(stderr, exitCode);
    },

    async testEnvironment(
      ctx?: AdapterEnvironmentTestContext
    ): Promise<AdapterEnvironmentTestResult> {
      const checks: AdapterEnvironmentCheck[] = [];
      let resolved;
      try {
        resolved = resolveRuntimeConfig(ctx?.adapterConfig, undefined);
      } catch (err) {
        checks.push({
          code: "config_valid",
          level: "error",
          message: err instanceof ConfigError ? err.message : String(err),
        });
        return { adapterType: ADAPTER_TYPE, status: "fail", checks, testedAt: new Date().toISOString() };
      }

      checks.push({ code: "config_valid", level: "info", message: "Adapter configuration resolved." });

      const entryPath = path.join(resolved.repoRoot, "tui_gateway", "entry.py");
      if (fs.existsSync(entryPath)) {
        checks.push({
          code: "repo_root_present",
          level: "info",
          message: "dein-agent checkout found.",
          detail: resolved.repoRoot,
        });
      } else {
        checks.push({
          code: "repo_root_present",
          level: "error",
          message: `Could not find tui_gateway/entry.py under repoRoot.`,
          detail: resolved.repoRoot,
          hint: "Set adapterConfig.repoRoot (or DEIN_AGENT_REPO_ROOT) to the dein-agent checkout path.",
        });
      }

      try {
        fs.accessSync(resolved.pythonBin, fs.constants.X_OK);
        checks.push({
          code: "python_executable",
          level: "info",
          message: "Python interpreter is present and executable.",
          detail: resolved.pythonBin,
        });
      } catch {
        checks.push({
          code: "python_executable",
          level: "error",
          message: `Python interpreter not found or not executable at ${resolved.pythonBin}.`,
          hint: "Build the venv (see README.HEADLESS.md) or set adapterConfig.pythonBin explicitly.",
        });
      }

      try {
        fs.mkdirSync(resolved.homeDir, { recursive: true });
        checks.push({
          code: "home_dir_writable",
          level: "info",
          message: "dein agent home directory is writable.",
          detail: resolved.homeDir,
        });
        const configPath = path.join(resolved.homeDir, "config.yaml");
        if (!fs.existsSync(configPath)) {
          checks.push({
            code: "model_config_present",
            level: "warn",
            message: "No config.yaml found under the dein agent home directory yet.",
            detail: configPath,
            hint: "Without it the core has no model provider configured; add one before the first real run.",
          });
        }
      } catch (err) {
        checks.push({
          code: "home_dir_writable",
          level: "error",
          message: `Cannot create/write the dein agent home directory: ${
            err instanceof Error ? err.message : String(err)
          }`,
          detail: resolved.homeDir,
        });
      }

      const status = checks.some((c) => c.level === "error")
        ? "fail"
        : checks.some((c) => c.level === "warn")
          ? "warn"
          : "pass";

      return { adapterType: ADAPTER_TYPE, status, checks, testedAt: new Date().toISOString() };
    },

    async execute(ctx: AdapterExecutionContext): Promise<AdapterExecutionResult> {
      let resolved;
      try {
        resolved = resolveRuntimeConfig(ctx.config, ctx.timeoutMs);
      } catch (err) {
        const message = err instanceof ConfigError ? err.message : String(err);
        return {
          exitCode: 1,
          signal: null,
          timedOut: false,
          errorMessage: message,
          errorCode: "config_invalid",
        };
      }

      await ctx.onMeta?.({
        adapterType: ADAPTER_TYPE,
        command: resolved.pythonBin,
        commandArgs: ["-m", "tui_gateway.entry"],
        cwd: resolved.repoRoot,
        env: { DEIN_AGENT_HOME: resolved.homeDir },
        commandNotes: [`isolated home dir: ${resolved.homeDir} (never ~/.hermes)`],
      });

      let client: GatewayClient;
      try {
        client = await GatewayClient.spawn({
          pythonBin: resolved.pythonBin,
          repoRoot: resolved.repoRoot,
          homeDir: resolved.homeDir,
          readyTimeoutMs: resolved.readyTimeoutMs,
          onStderr: (chunk) => {
            void ctx.onLog("stderr", chunk);
          },
        });
      } catch (err) {
        const gpe = err instanceof GatewayProcessError ? err : null;
        return {
          exitCode: 1,
          signal: null,
          timedOut: gpe?.code === "ready_timeout",
          errorMessage: err instanceof Error ? err.message : String(err),
          errorCode: gpe?.code ?? "spawn_failed",
        };
      }

      let timedOut = false;
      let errorMessage: string | null = null;
      let errorCode: string | null = null;
      let liveSessionId: string | null = null;
      let resumeId: string | null = null;
      let output: string | null = null;
      let usage;
      let model: string | null = null;

      // Everything from here on must run inside try/finally with
      // `client.dispose()` in the `finally` — including `ctx.onSpawn`,
      // which is a Cabinet-supplied callback outside this package's
      // control. If it throws (or any other step below throws
      // unexpectedly), the child process and its process group must still
      // be torn down rather than leaked.
      try {
        try {
          await ctx.onSpawn?.({
            pid: client.pid,
            processGroupId: client.processGroupId,
            startedAt: client.startedAt,
          });
        } catch (err) {
          errorMessage = err instanceof Error ? err.message : String(err);
          errorCode = "onspawn_failed";
        }

        if (!errorMessage) {
          try {
            const session = await acquireSession(client, ctx);
            liveSessionId = session.liveSessionId;
            resumeId = session.resumeId;

            const turn = await runTurn(client, ctx, liveSessionId, resolved.turnTimeoutMs);
            output = turn.streamedText || turn.finalText || null;

            if (turn.status !== "complete") {
              errorMessage =
                output || `Turn ended with status '${turn.status ?? "unknown"}' instead of 'complete'.`;
              errorCode = turn.status === "interrupted" ? "interrupted" : "turn_failed";
            }
          } catch (err) {
            const gpe = err instanceof GatewayProcessError ? err : null;
            timedOut = gpe?.code === "request_timeout" || gpe?.code === "ready_timeout";
            errorMessage = err instanceof Error ? err.message : String(err);
            errorCode = gpe?.code ?? "turn_failed";
          }
        }

        if (liveSessionId && !errorMessage) {
          usage = await fetchUsageBestEffort(client, liveSessionId);
          model = await fetchModelBestEffort(client, liveSessionId);
        }

        if (liveSessionId) {
          try {
            await client.request("session.close", { session_id: liveSessionId }, CLOSE_RPC_TIMEOUT_MS);
          } catch {
            // Best-effort — the process teardown in `finally` below
            // reclaims resources regardless of whether the RPC
            // session.close round-trip lands.
          }
        }
      } finally {
        await client.dispose();
      }

      const summary = output ? firstNonEmptyLine(output)?.slice(0, 300) || null : null;
      const exitInfo = client.getExitInfo();

      return {
        exitCode: errorMessage ? 1 : 0,
        signal: exitInfo?.signal ?? null,
        timedOut,
        errorMessage,
        errorCode,
        usage,
        sessionId: resumeId,
        sessionParams: resumeId ? { resumeId } : null,
        sessionDisplayId: resumeId ? deinAgentSessionCodec.getDisplayId?.({ resumeId }) ?? null : null,
        provider: null,
        model,
        billingType: "unknown",
        summary,
        output,
      };
    },
  };
}
