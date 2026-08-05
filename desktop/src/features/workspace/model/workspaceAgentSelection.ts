import type { CreateManagedAgentResponse } from "@/shared/api/types";

export function createdAgentSelectionId(
  created: CreateManagedAgentResponse | null,
): string | null {
  return created && created.spawnError === null ? created.agent.pubkey : null;
}
