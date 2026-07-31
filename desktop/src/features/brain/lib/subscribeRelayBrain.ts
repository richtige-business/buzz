import { relayClient } from "@/shared/api/relayClient";

/** Long-form notes (NIP-23) — the relay's shared knowledge surface. */
const LONG_FORM_KIND = 30023;

/**
 * Live-subscribe to new relay brain notes. Returns a dispose function. Fires
 * `onChange` on each new event so the Brain view can reload — the relay half of
 * "live", complementing the local filesystem watch. Best-effort: if the relay
 * isn't connected the caller falls back to local-only.
 */
export function subscribeRelayBrain(onChange: () => void): Promise<() => void> {
  return relayClient.subscribeLive(
    {
      kinds: [LONG_FORM_KIND],
      since: Math.floor(Date.now() / 1000),
      limit: 500,
    },
    () => onChange(),
  );
}
