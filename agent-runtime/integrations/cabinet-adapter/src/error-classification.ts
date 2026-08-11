import type { ConversationErrorClassification } from "./types.js";

/**
 * Turn raw stderr/exit-code evidence from a failed turn into a
 * classification Cabinet's UI can act on (retry / wait / fix environment)
 * instead of showing a raw stack trace. Mirrors the shape and intent of
 * Cabinet's own `classifyCommonError` (adapters/error-classification.ts)
 * but matches patterns specific to the dein agent core and its local
 * OpenAI-compatible model provider path (Ollama, etc.) rather than a
 * vendor CLI.
 */
export function classifyDeinAgentError(
  stderr: string,
  exitCode: number | null
): ConversationErrorClassification {
  const text = (stderr || "").slice(-8_000);

  if (!text.trim() && exitCode === null) {
    return {
      kind: "transport",
      hint:
        "The run produced no output at all. The dein agent core process may have crashed " +
        "before it started — check that Python and the repoRoot path are configured correctly.",
    };
  }

  if (
    /(?:command not found|no such file or directory|ENOENT|spawn .+ ENOENT|No module named ['"]?tui_gateway|executable file not found)/i.test(
      text
    )
  ) {
    return {
      kind: "cli_not_found",
      hint:
        "Cabinet could not start the dein agent core. Check that 'pythonBin' points at a " +
        "working Python (with the dein-agent package installed) and 'repoRoot' points at the " +
        "dein-agent checkout.",
    };
  }

  if (
    /(?:connection refused|ECONNREFUSED|Failed to establish a new connection|Max retries exceeded|could not connect)/i.test(
      text
    )
  ) {
    return {
      kind: "model_unavailable",
      hint:
        "The configured model endpoint (e.g. a local Ollama server) is not reachable. " +
        "Start it and confirm the base_url in the dein agent config matches.",
    };
  }

  if (/(?:api[-_ ]?key|unauthori[sz]ed|401(?!\d)|invalid credentials)/i.test(text)) {
    return {
      kind: "auth_expired",
      hint: "The configured model provider rejected the request. Check its API key/credentials.",
    };
  }

  if (/(?:rate[- ]?limit|too many requests|429(?!\d))/i.test(text)) {
    const retryMatch = /retry(?:-| )after[:\s]*(\d+)/i.exec(text);
    return {
      kind: "rate_limited",
      hint: "The model provider throttled this run. Wait and retry.",
      retryAfterSec: retryMatch?.[1] ? Number.parseInt(retryMatch[1], 10) : undefined,
    };
  }

  if (/(?:session not found|no such session|unknown session|session.{0,10}expired)/i.test(text)) {
    return {
      kind: "session_expired",
      hint:
        "The previous conversation's session is no longer available in the dein agent core's " +
        "state. Cabinet will start a fresh session on the next turn.",
    };
  }

  if (/(?:context.{0,10}(?:length|window).{0,10}exceeded|maximum context|too many tokens)/i.test(text)) {
    return {
      kind: "context_exceeded",
      hint: "This conversation is too long for the model's context window. Try compacting it.",
    };
  }

  if (/(?:timed? ?out|deadline exceeded|no gateway\.ready received)/i.test(text)) {
    return {
      kind: "timeout",
      hint:
        "The dein agent core did not respond in time. Local model inference can be slow on " +
        "CPU — consider raising the turn timeout or using a smaller/faster model.",
    };
  }

  if (/(?:ECONNRESET|ETIMEDOUT|socket hang up|network error|fetch failed)/i.test(text)) {
    return {
      kind: "transport",
      hint: "A transient network error occurred while talking to the model provider. Retry.",
    };
  }

  return {
    kind: "unknown",
    hint: "The run failed without a recognizable error pattern. Check the raw stderr for details.",
  };
}
