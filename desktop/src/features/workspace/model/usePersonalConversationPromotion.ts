import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";

import { channelsQueryKey } from "@/features/channels/hooks";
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
    void updateChannel({ channelId: channel.id, conversationKind: null })
      .then(() => queryClient.invalidateQueries({ queryKey: channelsQueryKey }))
      .catch(() => {
        // Keep the retry opportunity: a later channel refresh/effect may
        // successfully promote after a transient relay failure.
        promotedChannelId.current = null;
      });
  }, [channel, queryClient]);
}
