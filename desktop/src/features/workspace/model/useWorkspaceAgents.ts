import * as React from "react";

import { listManagedAgents } from "@/shared/api/tauri";
import { useRelayOrigin } from "@/shared/lib/useRelayOrigin";

import { buildWorkspaceRoster } from "./workspaceAgentRoster.ts";
import type { WorkspaceAgent } from "./workspaceAgentRoster.ts";

/**
 * The workspace's only agent source.
 *
 * Managed agents are local records, so the roster is present on first paint or
 * genuinely absent — there is no loading state to render. An empty roster means
 * the Welcome Team is not yet provisioned on this relay, not that it is still
 * loading.
 */
export function useWorkspaceAgents() {
  const relayUrl = useRelayOrigin();
  const [agents, setAgents] = React.useState<readonly WorkspaceAgent[]>([]);
  const [nonce, setNonce] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    void listManagedAgents()
      .then((managed) => {
        if (!cancelled) {
          setAgents(buildWorkspaceRoster(managed, relayUrl));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAgents([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [relayUrl, nonce]);

  return React.useMemo(
    () => ({
      agents,
      conductor: agents.find((agent) => agent.conductor) ?? null,
      reload: () => setNonce((n) => n + 1),
    }),
    [agents],
  );
}
