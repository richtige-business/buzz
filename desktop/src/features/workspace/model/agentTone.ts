/**
 * Orb tints, transferred from the design reference (`workspace-pages-v5.html`).
 *
 * The reference assigns a tone per role, so the agents it names take theirs by
 * definition. Anything it does not name — a user-created agent — derives a
 * stable tone from its persona ID instead, so nobody has to pick a colour.
 */

/** The reference's conductor purple. Reserved — no specialist may take it. */
export const CONDUCTOR_TONE = "#9270b7";

/** The reference's own per-role assignments for the starter team. */
const REFERENCE_TONES: Partial<Record<string, string>> = {
  "builtin:honey": "#5d9eb5",
  "builtin:bumble": "#7aa276",
};

/** Fallback pool for agents the reference never named. */
const SPECIALIST_TONES = ["#5d9eb5", "#b27692", "#7aa276", "#ba8c58"] as const;

export function agentTone(personaId: string, conductor: boolean): string {
  if (conductor) {
    return CONDUCTOR_TONE;
  }
  const assigned = REFERENCE_TONES[personaId];
  if (assigned) {
    return assigned;
  }
  let hash = 2166136261;
  for (let i = 0; i < personaId.length; i += 1) {
    hash ^= personaId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return SPECIALIST_TONES[Math.abs(hash) % SPECIALIST_TONES.length];
}
