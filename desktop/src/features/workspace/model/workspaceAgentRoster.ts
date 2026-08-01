import {
  CONDUCTOR_PERSONA_ID,
  WELCOME_TEAM_STARTERS,
  pickWelcomeTeamStarterAgentForRelay,
} from "@/features/onboarding/welcomeGuide";
import type { ManagedAgent } from "@/shared/api/types";

import { agentTone } from "./agentTone.ts";

/** One agent as the workspace surfaces render it. */
export type WorkspaceAgent = {
  /** Persona ID — stable across relays and reinstalls, so selection survives both. */
  id: string;
  /** Managed-agent identity, for operations against the instance. */
  pubkey: string;
  name: string;
  /** Galaxy-orb tint, derived from the persona ID. Never authored. */
  tone: string;
  online: boolean;
  conductor: boolean;
};

/**
 * The workspace roster: the Welcome Team, on the active relay, in starter order.
 *
 * An incomplete team returns nothing rather than a partial roster — a workspace
 * missing its conductor is the empty state, not a degraded one.
 */
export function buildWorkspaceRoster(
  agents: readonly ManagedAgent[],
  relayUrl: string | null,
): readonly WorkspaceAgent[] {
  const resolved = WELCOME_TEAM_STARTERS.map((starter) => {
    const agent = pickWelcomeTeamStarterAgentForRelay(
      [...agents],
      starter,
      relayUrl,
    );
    if (!agent) {
      return null;
    }
    const conductor = starter.personaId === CONDUCTOR_PERSONA_ID;
    return {
      id: starter.personaId,
      pubkey: agent.pubkey,
      name: agent.name || starter.name,
      tone: agentTone(starter.personaId, conductor),
      online: agent.status === "running",
      conductor,
    } satisfies WorkspaceAgent;
  });

  return resolved.every((entry) => entry !== null)
    ? (resolved as WorkspaceAgent[])
    : [];
}
