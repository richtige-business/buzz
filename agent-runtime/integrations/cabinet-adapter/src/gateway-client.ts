import { spawn, type ChildProcess } from "node:child_process";
import { NdjsonFramer, NdjsonFramerOverflowError, parseFrames } from "./ndjson-framer.js";

export interface GatewayEvent {
  type: string;
  payload?: Record<string, unknown>;
  [key: string]: unknown;
}

export type GatewayErrorCode =
  | "spawn_error"
  | "spawn_exited"
  | "ready_timeout"
  | "request_timeout"
  | "rpc_error"
  | "closed"
  | "buffer_overflow";

export class GatewayProcessError extends Error {
  readonly code: GatewayErrorCode;
  readonly stderrTail?: string;
  readonly rpcCode?: number;

  constructor(
    message: string,
    code: GatewayErrorCode,
    opts?: { stderrTail?: string; rpcCode?: number }
  ) {
    super(message);
    this.name = "GatewayProcessError";
    this.code = code;
    this.stderrTail = opts?.stderrTail;
    this.rpcCode = opts?.rpcCode;
  }
}

export interface GatewaySpawnOptions {
  pythonBin: string;
  repoRoot: string;
  homeDir: string;
  extraEnv?: Record<string, string>;
  onStderr?: (chunk: string) => void;
  readyTimeoutMs?: number;
}

interface PendingRequest {
  resolve: (value: Record<string, unknown>) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout | null;
}

const STDERR_TAIL_LIMIT = 8_000;

/**
 * Drives one dein agent core child process over newline-delimited
 * JSON-RPC on stdio: handshake (`gateway.ready`), request/response
 * correlation by `id`, and fan-out of unsolicited `event` notifications.
 * Mirrors the protocol dance in scripts/smoke_headless_driver.py, adapted
 * into a reusable client rather than a one-shot script.
 */
export class GatewayClient {
  readonly pid: number;
  readonly processGroupId: number | null;
  readonly startedAt: string;

  private readonly child: ChildProcess;
  private readonly framer = new NdjsonFramer();
  private readonly pending = new Map<string, PendingRequest>();
  private readonly eventHandlers = new Set<(evt: GatewayEvent) => void>();
  private stderrTail = "";
  private nextId = 1;
  private closed = false;
  private exitInfo: { code: number | null; signal: NodeJS.Signals | null } | null = null;

  private constructor(child: ChildProcess, startedAt: string) {
    this.child = child;
    this.pid = child.pid ?? -1;
    // Spawned with `detached: true` on POSIX below, so the child is its own
    // process group leader: pid === pgid. Lets us reliably signal a whole
    // subprocess tree (e.g. tool-call children the core spawns) on timeout.
    this.processGroupId = process.platform === "win32" ? null : this.pid;
    this.startedAt = startedAt;

    child.stdout?.on("data", (buf: Buffer) => this.handleStdout(buf.toString("utf8")));
    child.stderr?.on("data", (buf: Buffer) => this.handleStderr(buf.toString("utf8")));
    child.on("close", (code, signal) => {
      this.exitInfo = { code, signal };
      this.closed = true;
      this.rejectAllPending(
        new GatewayProcessError(
          `dein agent core exited (code=${code ?? "null"}, signal=${signal ?? "null"}) before responding.`,
          "spawn_exited",
          { stderrTail: this.stderrTail }
        )
      );
    });
  }

  static async spawn(opts: GatewaySpawnOptions): Promise<GatewayClient> {
    const startedAt = new Date().toISOString();
    // Both env vars are pinned to the same isolated, explicit homeDir —
    // belt-and-suspenders so that no code path inside the core (whether it
    // reads DEIN_AGENT_HOME or the legacy HERMES_HOME fallback) can ever
    // resolve to an inherited ~/.hermes from the parent shell environment.
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      ...opts.extraEnv,
      DEIN_AGENT_HOME: opts.homeDir,
      HERMES_HOME: opts.homeDir,
      PYTHONPATH: opts.repoRoot,
      HERMES_PYTHON_SRC_ROOT: opts.repoRoot,
    };

    let child: ChildProcess;
    try {
      child = spawn(opts.pythonBin, ["-m", "tui_gateway.entry"], {
        cwd: opts.repoRoot,
        env,
        stdio: ["pipe", "pipe", "pipe"],
        detached: process.platform !== "win32",
      });
    } catch (err) {
      throw new GatewayProcessError(
        `Failed to spawn the dein agent core (${opts.pythonBin}): ${
          err instanceof Error ? err.message : String(err)
        }`,
        "spawn_error"
      );
    }

    const client = new GatewayClient(child, startedAt);
    if (opts.onStderr) {
      client.onRawStderr(opts.onStderr);
    }

    await client.waitForSpawnOrError();
    await client.waitForReady(opts.readyTimeoutMs ?? 20_000);
    return client;
  }

  private rawStderrHandlers: Array<(chunk: string) => void> = [];
  private onRawStderr(handler: (chunk: string) => void): void {
    this.rawStderrHandlers.push(handler);
  }

  private handleStderr(chunk: string): void {
    this.stderrTail = (this.stderrTail + chunk).slice(-STDERR_TAIL_LIMIT);
    for (const handler of this.rawStderrHandlers) handler(chunk);
  }

  private handleStdout(chunk: string): void {
    let lines: string[];
    try {
      lines = this.framer.push(chunk);
    } catch (err) {
      // The framer only throws on unbounded partial-line growth (see
      // NdjsonFramerOverflowError) — a wedged or misbehaving core that has
      // stopped terminating lines. This handler runs synchronously inside
      // the child's stdout 'data' event, so an uncaught throw here would
      // propagate as an unhandled exception and could crash the *host*
      // (Cabinet) process. Treat it the same as any other fatal transport
      // failure: reject all in-flight requests, mark the client closed, and
      // kill the child — it cannot be trusted to ever resync.
      const overflowError =
        err instanceof NdjsonFramerOverflowError
          ? new GatewayProcessError(err.message, "buffer_overflow", { stderrTail: this.stderrTail })
          : new GatewayProcessError(
              err instanceof Error ? err.message : String(err),
              "buffer_overflow",
              { stderrTail: this.stderrTail }
            );
      this.closed = true;
      this.rejectAllPending(overflowError);
      try {
        this.child.kill("SIGKILL");
      } catch {
        // process may already be gone
      }
      return;
    }
    this.dispatchLines(lines);
  }

  private dispatchLines(lines: string[]): void {
    const { parsed } = parseFrames(lines);
    for (const frame of parsed) {
      const value = frame.value as Record<string, unknown>;
      if (value && typeof value === "object") {
        if (typeof value.id === "string" || typeof value.id === "number") {
          this.resolvePending(String(value.id), value);
        } else if (value.method === "event" && value.params && typeof value.params === "object") {
          const params = value.params as GatewayEvent;
          for (const handler of this.eventHandlers) handler(params);
        }
      }
      // Malformed/unrecognized lines are intentionally swallowed here (not
      // thrown) — a stray non-JSON-RPC line on stdout must not take down an
      // otherwise-healthy turn, matching the tolerant behaviour of
      // Cabinet's own consumeClaudeStreamJson.
    }
  }

  private resolvePending(id: string, frame: Record<string, unknown>): void {
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    if (pending.timer) clearTimeout(pending.timer);
    if ("error" in frame && frame.error) {
      const error = frame.error as { code?: number; message?: string };
      pending.reject(
        new GatewayProcessError(error.message || "RPC error", "rpc_error", {
          rpcCode: error.code,
        })
      );
      return;
    }
    pending.resolve((frame.result as Record<string, unknown>) ?? {});
  }

  private rejectAllPending(error: Error): void {
    for (const [, pending] of this.pending) {
      if (pending.timer) clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }

  private waitForSpawnOrError(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (typeof this.child.pid === "number" && this.child.pid > 0) {
        resolve();
        return;
      }
      this.child.once("error", (err) => {
        reject(
          new GatewayProcessError(
            `Failed to spawn the dein agent core: ${err.message}`,
            "spawn_error"
          )
        );
      });
      this.child.once("spawn", () => resolve());
    });
  }

  private waitForReady(timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const handler = (evt: GatewayEvent) => {
        if (evt.type === "gateway.ready" && !settled) {
          settled = true;
          cleanup();
          resolve();
        }
      };
      const onClose = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(
          new GatewayProcessError(
            "dein agent core exited before it finished starting up.",
            "spawn_exited",
            { stderrTail: this.stderrTail }
          )
        );
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(
          new GatewayProcessError(
            `Timed out after ${timeoutMs}ms waiting for the dein agent core to start ` +
              "(no gateway.ready received).",
            "ready_timeout",
            { stderrTail: this.stderrTail }
          )
        );
      }, timeoutMs);
      const cleanup = () => {
        clearTimeout(timer);
        this.eventHandlers.delete(handler);
        this.child.off("close", onClose);
      };
      this.eventHandlers.add(handler);
      this.child.once("close", onClose);
    });
  }

  /** Send a JSON-RPC request and await its matching response by id. */
  request(
    method: string,
    params: Record<string, unknown>,
    timeoutMs: number
  ): Promise<Record<string, unknown>> {
    if (this.closed) {
      return Promise.reject(
        new GatewayProcessError("dein agent core process has already exited.", "closed", {
          stderrTail: this.stderrTail,
        })
      );
    }
    const id = String(this.nextId++);
    const frame = { id, jsonrpc: "2.0", method, params };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(
          new GatewayProcessError(
            `Timed out after ${timeoutMs}ms waiting for a response to '${method}'.`,
            "request_timeout",
            { stderrTail: this.stderrTail }
          )
        );
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.child.stdin?.write(JSON.stringify(frame) + "\n");
      } catch (err) {
        this.pending.delete(id);
        clearTimeout(timer);
        reject(
          new GatewayProcessError(
            `Failed to write '${method}' to the dein agent core's stdin: ${
              err instanceof Error ? err.message : String(err)
            }`,
            "closed"
          )
        );
      }
    });
  }

  /** Subscribe to unsolicited `event` notifications. Returns an unsubscribe fn. */
  onEvent(handler: (evt: GatewayEvent) => void): () => void {
    this.eventHandlers.add(handler);
    return () => this.eventHandlers.delete(handler);
  }

  getStderrTail(): string {
    return this.stderrTail;
  }

  getExitInfo(): { code: number | null; signal: NodeJS.Signals | null } | null {
    return this.exitInfo;
  }

  isClosed(): boolean {
    return this.closed;
  }

  /** Best-effort graceful-then-forceful shutdown. Always resolves. */
  async dispose(gracePeriodMs = 3_000): Promise<void> {
    if (this.closed) return;
    const signalTarget = (signal: NodeJS.Signals) => {
      if (process.platform !== "win32" && this.processGroupId && this.processGroupId > 0) {
        try {
          process.kill(-this.processGroupId, signal);
          return;
        } catch {
          // fall through to direct child signal
        }
      }
      try {
        this.child.kill(signal);
      } catch {
        // process may already be gone
      }
    };

    try {
      this.child.stdin?.end();
    } catch {
      // ignore EPIPE-style races on shutdown
    }

    await new Promise<void>((resolve) => {
      if (this.closed) {
        resolve();
        return;
      }
      const onClose = () => {
        clearTimeout(killTimer);
        resolve();
      };
      this.child.once("close", onClose);
      signalTarget("SIGTERM");
      const killTimer = setTimeout(() => {
        signalTarget("SIGKILL");
      }, gracePeriodMs);
    });
  }
}
