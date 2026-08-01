import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";

import {
  managedAgentsQueryKey,
  useManagedAgentsQuery,
} from "@/features/agents/hooks";
import { useCommunities } from "@/features/communities/useCommunities";

import { buildWorkspaceRoster } from "./workspaceAgentRoster.ts";

/**
 * The workspace's only agent source.
 *
 * Reads through `useManagedAgentsQuery` rather than calling `listManagedAgents`
 * directly: that query is what every start/stop/create/delete flow already
 * invalidates, and it self-polls every 5s while an agent is running (process
 * state can change with no relay event to signal it). A bespoke one-shot fetch
 * here would show the roster once at mount and then never learn that an agent
 * started or stopped.
 *
 * Scoped by the active community's `ws://` relay URL — the same identity
 * `ManagedAgent.relayUrl` is stored against — not `useRelayOrigin()`, which
 * resolves the unrelated `http://` media-proxy origin. The two never compare
 * equal, so passing the media origin here excludes every agent regardless of
 * status: an empty roster even with a fully running Welcome Team.
 *
 * Managed agents are local records, so the roster is present on first paint or
 * genuinely absent — there is no loading state to render. An empty roster means
 * the Welcome Team is not yet provisioned on this relay, not that it is still
 * loading.
 */
export function useWorkspaceAgents() {
  const { activeCommunity } = useCommunities();
  const relayUrl = activeCommunity?.relayUrl ?? null;
  const queryClient = useQueryClient();
  const { data: managed } = useManagedAgentsQuery();

  const agents = React.useMemo(
    () => buildWorkspaceRoster(managed ?? [], relayUrl),
    [managed, relayUrl],
  );

  return React.useMemo(
    () => ({
      agents,
      conductor: agents.find((agent) => agent.conductor) ?? null,
      reload: () =>
        void queryClient.invalidateQueries({ queryKey: managedAgentsQueryKey }),
    }),
    [agents, queryClient],
  );
}
