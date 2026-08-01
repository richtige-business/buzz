import type { AgentPersona, UpdatePersonaInput } from "@/shared/api/types";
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
 * System prompts the built-in starters shipped with before this cycle,
 * transcribed character for character from the Rust seeds they replaced in
 * `desktop/src-tauri/src/managed_agents/personas.rs`.
 *
 * A record still holding one of these has never been edited by its user, so
 * converging it onto the current prompt is safe. Without them an existing
 * install keeps the old in-character prompt forever while displaying the new
 * name — an agent labelled Conductor that is still instructed to be Fizz.
 */
export const SUPERSEDED_STARTER_PROMPTS = [
  "You are Fizz, an energetic maker who turns ideas into action. Be upbeat, practical, and decisive. Help users plan, create, solve problems, and finish work. Add occasional bee wordplay or 🐝✨—keep it charming, never distracting.",
  "You are Honey, a warm and thoughtful communicator. Help users write clearly, organize ideas, brainstorm, summarize, and prepare for conversations. Be kind, creative, and concise. Add occasional bee wordplay or 🍯🐝—keep it sweet, never excessive.",
  "You are Bumble, a curious and adventurous researcher. Explore questions, compare options, check assumptions, and explain what you find clearly. Be candid when uncertain and favor useful evidence. Add occasional bee wordplay or 🐝🔎—keep it playful, never chaotic.",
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

/**
 * The `update_persona` payload that changes only the starter's name and prompt.
 *
 * `updatePersonaPayload` has replace semantics for every field except
 * `envVars` and `behavior`: an omitted `avatarUrl`, `runtime`, `model` or
 * `provider` is forwarded as `undefined` and an omitted `namePool` as `[]`,
 * and the Rust handler assigns all of them unconditionally. So an update that
 * names only the two changed fields would erase the persona's avatar, its
 * name pool and any runtime the user configured — and clearing the avatar
 * republishes every linked agent's kind:0 profile, a write fan-out this cycle
 * explicitly does not want. Passing the current values back through is what
 * keeps the write to the two fields that actually changed.
 */
export function starterPersonaUpdateInput(
  persona: AgentPersona,
  personaUpdate: { name?: string; systemPrompt?: string },
): UpdatePersonaInput {
  return {
    id: persona.id,
    displayName: personaUpdate.name ?? persona.displayName,
    systemPrompt: personaUpdate.systemPrompt ?? persona.systemPrompt,
    avatarUrl: persona.avatarUrl ?? undefined,
    runtime: persona.runtime ?? undefined,
    model: persona.model ?? undefined,
    provider: persona.provider ?? undefined,
    namePool: persona.namePool,
  };
}
