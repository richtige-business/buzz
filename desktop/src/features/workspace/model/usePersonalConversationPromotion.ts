import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";

import { channelsQueryKey } from "@/features/channels/hooks";
import { useOptionalWorkspaceShell } from "./WorkspaceShellContext";
import { shouldPromotePersonalAgentConversation } from "./personalAgentConversations";
import { updateChannel } from "@/shared/api/tauri";
import type { Channel } from "@/shared/api/types";

/**
 * Clears the personal-only classification once membership has reached three.
 * The channel ID and its complete history are deliberately retained.
 */
export function usePersonalConversationPromotion(
  channel: Channel | null,
): void {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const shell = useOptionalWorkspaceShell();
  const promotedChannelId = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (
      !channel ||
      !shouldPromotePersonalAgentConversation(channel) ||
      promotedChannelId.current === channel.id
    ) {
      return;
    }
    promotedChannelId.current = channel.id;
    // Leave the personal-chat route in the same tick as the classification
    // update. The update command can synchronously notify relay/cache observers
    // before its promise settles; remaining on /chats/:id for that render would
    // trip the route's personal-only guard.
    shell?.setArea("spaces");
    void navigate({
      to: "/channels/$channelId",
      params: { channelId: channel.id },
      replace: true,
    })
      .then(async () => {
        shell?.endChat();
        await updateChannel({
          channelId: channel.id,
          conversationKind: null,
        });
        await queryClient.invalidateQueries({ queryKey: channelsQueryKey });
      })
      .catch(() => {
        // Keep the retry opportunity: a later channel refresh/effect may
        // successfully promote after a transient relay failure.
        promotedChannelId.current = null;
      });
  }, [channel, navigate, queryClient, shell]);
}
