import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";

import { useAppNavigation } from "@/app/navigation/useAppNavigation";
import { useChannelsQuery } from "@/features/channels/hooks";
import { InboxScreenRoute } from "@/features/home/ui/InboxScreenRoute";
import {
  consumePendingWelcomeChannel,
  WELCOME_CHANNEL_READY_EVENT,
} from "@/features/onboarding/welcome";
import { useOptionalWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import { HomeDashboard } from "@/features/workspace/ui/dashboard/HomeDashboard";
import { SpacesDashboard } from "@/features/workspace/ui/dashboard/SpacesDashboard";

type HomeRouteSearch = {
  item?: string;
  profile?: string;
  profileTab?: string;
  profileView?: string;
};

function validateHomeSearch(search: Record<string, unknown>): HomeRouteSearch {
  return {
    item:
      typeof search.item === "string" && search.item.length > 0
        ? search.item
        : undefined,
    profile:
      typeof search.profile === "string" && search.profile.length > 0
        ? search.profile
        : undefined,
    profileTab:
      typeof search.profileTab === "string" && search.profileTab.length > 0
        ? search.profileTab
        : undefined,
    profileView:
      typeof search.profileView === "string" && search.profileView.length > 0
        ? search.profileView
        : undefined,
  };
}

export const Route = createFileRoute("/")({
  validateSearch: validateHomeSearch,
  component: HomeRouteComponent,
});

/**
 * `/` is the deins Home dashboard — the personal command centre.
 *
 * Buzz's inbox still serves this route for deep links that address a feed item
 * or a profile, and is otherwise reached from the Inbox icon in the top chrome.
 * The pending-welcome-channel redirect stays here because this is the route the
 * app starts on.
 */
function HomeRouteComponent() {
  const search = Route.useSearch();
  const shell = useOptionalWorkspaceShell();
  useWelcomeChannelRedirect();

  if (search.item || search.profile) {
    return <InboxScreenRoute />;
  }

  // The dashboard follows the sidebar scope rather than a separate route, so
  // switching Home ⇄ Spaces never loses the surface you are on.
  return shell?.area === "spaces" ? <SpacesDashboard /> : <HomeDashboard />;
}

function useWelcomeChannelRedirect() {
  const { goChannel } = useAppNavigation();
  const channelsQuery = useChannelsQuery();
  const channels = channelsQuery.data ?? [];
  const availableChannelIds = React.useMemo(
    () => new Set(channels.map((channel) => channel.id)),
    [channels],
  );
  const availableChannelIdsRef = React.useRef(availableChannelIds);
  const openPendingWelcomeChannel = React.useCallback(
    (ids: ReadonlySet<string>) => {
      const welcomeChannelId = consumePendingWelcomeChannel(ids);
      if (!welcomeChannelId) {
        return;
      }

      void goChannel(welcomeChannelId, { replace: true });
    },
    [goChannel],
  );

  React.useEffect(() => {
    availableChannelIdsRef.current = availableChannelIds;
  }, [availableChannelIds]);

  React.useEffect(() => {
    function handleWelcomeChannelReady() {
      openPendingWelcomeChannel(availableChannelIdsRef.current);
    }

    window.addEventListener(
      WELCOME_CHANNEL_READY_EVENT,
      handleWelcomeChannelReady,
    );
    return () => {
      window.removeEventListener(
        WELCOME_CHANNEL_READY_EVENT,
        handleWelcomeChannelReady,
      );
    };
  }, [openPendingWelcomeChannel]);

  React.useEffect(() => {
    openPendingWelcomeChannel(availableChannelIds);
  }, [availableChannelIds, openPendingWelcomeChannel]);
}
