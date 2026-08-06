import {
  CONDUCTOR_PERSONA_ID,
  WELCOME_TEAM_STARTERS,
} from "@/features/onboarding/welcomeGuide";
import type { ManagedAgent } from "@/shared/api/types";

import { agentTone } from "./agentTone.ts";

/** One agent as the workspace surfaces render it. */
export type WorkspaceAgent = {
  /** Managed-agent identity — multiple instances of a persona never collide. */
  id: string;
  /** Managed-agent identity, for operations against the instance. */
  pubkey: string;
  personaId: string | null;
  name: string;
  /** Galaxy-orb tint, derived from the persona ID. Never authored. */
  tone: string;
  online: boolean;
  conductor: boolean;
};

/**
 * The workspace roster: every managed agent on the active relay.
 * Welcome-Team agents retain their familiar order; custom agents follow their
 * creation timestamp so a just-created agent is immediately selectable.
 */
export function buildWorkspaceRoster(
  agents: readonly ManagedAgent[],
  relayUrl: string | null,
): readonly WorkspaceAgent[] {
  if (!relayUrl) return [];
  const starterOrder = new Map<string, number>(
    WELCOME_TEAM_STARTERS.map((starter, index) => [starter.personaId, index]),
  );
  return agents
    .filter((agent) => agent.relayUrl === relayUrl)
    .map((agent) => {
      const conductor = agent.personaId === CONDUCTOR_PERSONA_ID;
      return {
        id: agent.pubkey,
        pubkey: agent.pubkey,
        personaId: agent.personaId,
        name: agent.name,
        tone: agentTone(agent.personaId ?? agent.pubkey, conductor),
        online: agent.status === "running",
        conductor,
      } satisfies WorkspaceAgent;
    })
    .sort((left, right) => {
      if (left.conductor !== right.conductor) return left.conductor ? -1 : 1;
      const leftStarter = left.personaId
        ? starterOrder.get(left.personaId)
        : undefined;
      const rightStarter = right.personaId
        ? starterOrder.get(right.personaId)
        : undefined;
      if (leftStarter !== undefined || rightStarter !== undefined) {
        return (
          (leftStarter ?? Number.MAX_SAFE_INTEGER) -
          (rightStarter ?? Number.MAX_SAFE_INTEGER)
        );
      }
      return left.pubkey.localeCompare(right.pubkey);
    });
}
