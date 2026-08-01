import type { WelcomeTeamStarterDefinition } from "./welcomeGuide.ts";

/**
 * Display names the built-in starters shipped with before this cycle. A record
 * still holding one of these was never renamed by its user, so converging it is
 * safe; anything else is a user edit and is left alone.
 */
export const SUPERSEDED_STARTER_NAMES = [
  "Fizz",
  "Honey",
  "Bumble",
  "Kit",
] as const;

/**
 * The name and prompt changes needed to bring one starter record onto the
 * current definition, or `null` when it already matches.
 *
 * Returning `null` for a converged record is what keeps this idempotent:
 * writing a persona republishes its kind:30175 event, so an unconditional
 * write would hit the relay on every app start.
 */
export function starterIdentityUpdate(
  current: { name: string; systemPrompt: string | null },
  starter: WelcomeTeamStarterDefinition,
  supersededNames: readonly string[],
  supersededPrompts: readonly string[],
): { name?: string; systemPrompt?: string } | null {
  const update: { name?: string; systemPrompt?: string } = {};

  const nameIsOurs =
    current.name === starter.name || supersededNames.includes(current.name);
  if (nameIsOurs && current.name !== starter.name) {
    update.name = starter.name;
  }

  const currentPrompt = current.systemPrompt ?? "";
  const promptIsOurs =
    currentPrompt === starter.systemPrompt ||
    supersededPrompts.includes(currentPrompt) ||
    currentPrompt === "";
  if (promptIsOurs && currentPrompt !== starter.systemPrompt) {
    update.systemPrompt = starter.systemPrompt;
  }

  return Object.keys(update).length > 0 ? update : null;
}

export type StarterReconciliation = {
  personaUpdate: { name?: string; systemPrompt?: string } | null;
  instanceUpdate: { name?: string; systemPrompt?: string } | null;
};

/**
 * Both identity decisions for one starter, taken together.
 *
 * Extracted from the provisioning loop so the guard, the independence of the
 * two records, and the no-op case are testable without a relay or a Tauri
 * bridge — the write itself is a one-liner around this result.
 */
export function reconcileStarter(
  persona: {
    displayName: string;
    systemPrompt: string | null;
    isBuiltIn: boolean;
  },
  existing: { name: string; systemPrompt: string | null } | null,
  starter: WelcomeTeamStarterDefinition,
  supersededNames: readonly string[],
  supersededPrompts: readonly string[],
): StarterReconciliation {
  const personaUpdate = persona.isBuiltIn
    ? starterIdentityUpdate(
        { name: persona.displayName, systemPrompt: persona.systemPrompt },
        starter,
        supersededNames,
        supersededPrompts,
      )
    : null;

  const instanceUpdate = existing
    ? starterIdentityUpdate(
        { name: existing.name, systemPrompt: existing.systemPrompt },
        starter,
        supersededNames,
        supersededPrompts,
      )
    : null;

  return { personaUpdate, instanceUpdate };
}
