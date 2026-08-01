/**
 * Orb tints, transferred from the design reference (`workspace-pages-v5.html`).
 *
 * The tint is derived, never authored: a new agent gets a stable colour with
 * nobody assigning one, and the same agent is the same colour on every machine.
 */

/** The reference's conductor purple. Reserved — no specialist may take it. */
export const CONDUCTOR_TONE = "#9270b7";

const SPECIALIST_TONES = ["#5d9eb5", "#b27692", "#7aa276", "#ba8c58", "#c67570"] as const;

export function agentTone(personaId: string, conductor: boolean): string {
  if (conductor) {
    return CONDUCTOR_TONE;
  }
  let hash = 0;
  for (let i = 0; i < personaId.length; i += 1) {
    hash = (hash * 31 + personaId.charCodeAt(i)) | 0;
  }
  return SPECIALIST_TONES[Math.abs(hash) % SPECIALIST_TONES.length];
}
