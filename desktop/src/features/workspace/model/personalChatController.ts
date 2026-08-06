import type {
  Channel,
  CreateChannelInput,
  ManagedAgent,
  SendChannelMessageResult,
} from "@/shared/api/types";
import {
  reducePersonalChatSetup,
  type PersonalChatSetupAction,
  type PersonalChatSetupState,
} from "./personalChatSetupMachine";

type PersonalChatAgent = ManagedAgent;

export type PersonalChatControllerDeps = {
  startAgent: (pubkey: string) => Promise<PersonalChatAgent>;
  createChannel: (input: CreateChannelInput) => Promise<Channel>;
  attachAgent: (channelId: string, agent: PersonalChatAgent) => Promise<void>;
  sendMessage: (
    channel: Channel,
    content: string,
    recipientPubkey: string,
  ) => Promise<Pick<SendChannelMessageResult, "eventId">>;
};

/** Advances exactly the remaining setup stages; retries never recreate a channel. */
export async function runPersonalChatSetup(
  state: PersonalChatSetupState,
  agent: PersonalChatAgent,
  deps: PersonalChatControllerDeps,
  dispatch: (action: PersonalChatSetupAction) => void,
): Promise<boolean> {
  let current = state;
  const emit = (action: PersonalChatSetupAction) => {
    current = reducePersonalChatSetup(current, action);
    dispatch(action);
  };

  try {
    let activeAgent = agent;
    if (current.stage === "starting-agent") {
      if (!isRunning(agent)) activeAgent = await deps.startAgent(agent.pubkey);
      emit({ type: "agent-started" });
    }
    if (current.stage === "creating-channel") {
      const channel = await deps.createChannel({
        name: conversationTitle(current.prompt),
        channelType: "stream",
        visibility: "private",
        conversationKind: "personal_agent",
      });
      emit({ type: "channel-created", channel });
    }
    if (current.stage === "attaching-agent") {
      const channel = requireChannel(current);
      await deps.attachAgent(channel.id, activeAgent);
      emit({ type: "agent-attached" });
    }
    if (current.stage === "sending") {
      const channel = requireChannel(current);
      const sent = await deps.sendMessage(
        channel,
        current.prompt,
        activeAgent.pubkey,
      );
      emit({ type: "sent", eventId: sent.eventId });
    }
    return current.stage === "ready";
  } catch (error) {
    emit({
      type: "failed",
      error:
        error instanceof Error ? error.message : "Could not start agent chat.",
    });
    return false;
  }
}

function isRunning(agent: PersonalChatAgent): boolean {
  return agent.status === "running" || agent.status === "deployed";
}

function requireChannel(state: PersonalChatSetupState): Channel {
  if (!state.channel) throw new Error("Personal chat channel is unavailable.");
  return state.channel;
}

function conversationTitle(prompt: string): string {
  const compact = prompt.replaceAll(/\s+/g, " ").trim();
  return compact.length > 48 ? `${compact.slice(0, 48)}…` : compact;
}
