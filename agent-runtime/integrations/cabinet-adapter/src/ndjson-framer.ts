/**
 * Newline-delimited JSON-RPC framing over a raw byte/text stream.
 *
 * The dein agent core (tui_gateway.entry) writes one JSON object per line on
 * stdout, both for responses and for unsolicited `event` notifications (see
 * docs/HEADLESS.md and scripts/smoke_headless_driver.py, which this mirrors).
 * A child process's stdout arrives in arbitrary chunks — a single `data`
 * event can contain zero, one, or many complete lines, and any line can be
 * split across two chunks. This module isolates exactly that framing
 * problem so it can be unit-tested without a real subprocess.
 *
 * Split into two pure stages, mirroring Cabinet's own
 * `consumeClaudeStreamJson` shape (buffer/split/parse):
 *   1. `NdjsonFramer` — byte/text framing only, no JSON semantics.
 *   2. `parseFrames` — JSON.parse over already-framed lines, with parse
 *      failures reported rather than thrown (a malformed line must not take
 *      down an otherwise-healthy turn).
 */

/**
 * Hard cap on the buffered, not-yet-newline-terminated partial line.
 *
 * A single legitimate JSON-RPC frame (e.g. a large `message.delta` payload)
 * can be several hundred KB and must not trip this; a peer that never sends
 * a newline at all (wedged/misbehaving core) must not be allowed to grow
 * this buffer without bound and OOM the host process. 16 MiB is generous
 * headroom above any realistic single-line frame while still being a hard
 * ceiling.
 */
export const MAX_BUFFERED_LINE_BYTES = 16 * 1024 * 1024;

export class NdjsonFramerOverflowError extends Error {
  constructor(bufferedBytes: number, limitBytes: number) {
    super(
      `NdjsonFramer buffer exceeded ${limitBytes} bytes (${bufferedBytes} buffered) without a ` +
        "newline — the peer is either sending a single line far larger than any expected " +
        "frame, or has stopped terminating lines entirely."
    );
    this.name = "NdjsonFramerOverflowError";
  }
}

export class NdjsonFramer {
  private buffer = "";

  /**
   * Feed a raw chunk of text. Returns any complete, non-blank lines found
   * across this call and previously buffered partial text. The trailing
   * (possibly incomplete) line is retained internally for the next call.
   *
   * Throws `NdjsonFramerOverflowError` if the retained partial-line buffer
   * would exceed `MAX_BUFFERED_LINE_BYTES` — see that constant's doc comment.
   */
  push(chunk: string): string[] {
    this.buffer += chunk;
    const lines = this.buffer.split(/\r?\n/);
    // The last element is always the remainder after the final newline in
    // the accumulated buffer — empty string if the chunk ended exactly on a
    // newline, or a partial line otherwise. Either way it does not belong
    // in the completed-lines batch yet.
    this.buffer = lines.pop() ?? "";
    if (Buffer.byteLength(this.buffer, "utf8") > MAX_BUFFERED_LINE_BYTES) {
      const bufferedBytes = Buffer.byteLength(this.buffer, "utf8");
      this.buffer = "";
      throw new NdjsonFramerOverflowError(bufferedBytes, MAX_BUFFERED_LINE_BYTES);
    }
    return lines.map((line) => line.trim()).filter((line) => line.length > 0);
  }

  /**
   * Flush any trailing buffered text as a final line (e.g. when the child
   * process's stdout closes without a trailing newline). Returns an empty
   * array if nothing is buffered or the remainder is blank.
   */
  flush(): string[] {
    const trailing = this.buffer.trim();
    this.buffer = "";
    return trailing ? [trailing] : [];
  }

  /** Current partial-line buffer contents, for diagnostics/tests only. */
  peekBuffer(): string {
    return this.buffer;
  }
}

export interface ParsedFrame<T = unknown> {
  raw: string;
  value: T;
}

export interface FrameParseError {
  raw: string;
  error: Error;
}

export interface ParseFramesResult {
  parsed: ParsedFrame[];
  errors: FrameParseError[];
}

/**
 * Parse a batch of already-framed (newline-stripped) lines as JSON. Lines
 * that fail to parse are collected as errors rather than thrown, so one
 * malformed/truncated line (e.g. from a racing partial write) does not
 * abort processing of the rest of the batch.
 */
export function parseFrames(rawLines: string[]): ParseFramesResult {
  const parsed: ParsedFrame[] = [];
  const errors: FrameParseError[] = [];
  for (const raw of rawLines) {
    try {
      parsed.push({ raw, value: JSON.parse(raw) as unknown });
    } catch (err) {
      errors.push({
        raw,
        error: err instanceof Error ? err : new Error(String(err)),
      });
    }
  }
  return { parsed, errors };
}
