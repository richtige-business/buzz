import type { AdapterSessionCodec } from "./types.js";

/**
 * The native resume handle for the dein agent core.
 *
 * IMPORTANT, and NOT documented in docs/HEADLESS.md (discovered while
 * building this adapter — see task-3-report.md "Cabinet-interface /
 * protocol discrepancies"): `session.create` returns TWO different ids:
 *
 *   - `session_id` — an 8-char hex string, valid only as a key into the
 *     core's in-memory `_sessions` dict for the lifetime of that one
 *     process (used by `prompt.submit`, `session.close`, `session.usage`).
 *   - `stored_session_id` — a long timestamped key (e.g.
 *     "20260810_153002_5231a0") that is the actual primary key of the
 *     `sessions` row in state.db, and the ONLY id `session.resume` can find
 *     from a brand-new process (`db.get_session(target)` queries by this
 *     column — see hermes_state.py:6246).
 *
 * A resume in a new process re-mints yet another short-lived `session_id`
 * for that process's in-memory handle, but keeps the SAME durable
 * `stored_session_id` (echoed back as `resumed`) — so `resumeId` here stays
 * stable turn over turn even though the underlying `session_id` does not.
 * This codec carries only `resumeId` (the durable key); the adapter tracks
 * the short-lived `session_id` itself, purely process-local.
 */
export interface DeinAgentSessionParams {
  resumeId: string;
}

function readNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export const deinAgentSessionCodec: AdapterSessionCodec = {
  deserialize(raw) {
    if (!raw || typeof raw !== "object") return null;
    const resumeId = readNonEmptyString((raw as Record<string, unknown>).resumeId);
    if (!resumeId) return null;
    return { resumeId } satisfies DeinAgentSessionParams;
  },
  serialize(params) {
    const resumeId = readNonEmptyString(params?.resumeId);
    if (!resumeId) return null;
    return { resumeId } satisfies DeinAgentSessionParams;
  },
  getDisplayId(params) {
    const resumeId = readNonEmptyString(params?.resumeId);
    return resumeId ? `dein agent · ${resumeId.slice(-8)}` : null;
  },
};
