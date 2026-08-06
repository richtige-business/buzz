import type { Channel } from "@/shared/api/types";

export type PersonalChatSetupStage =
  | "idle"
  | "starting-agent"
  | "creating-channel"
  | "attaching-agent"
  | "sending"
  | "ready"
  | "error";

type ActiveStage = Exclude<PersonalChatSetupStage, "idle" | "ready" | "error">;

export type PersonalChatSetupState = {
  requestId: string | null;
  prompt: string;
  agentPubkey: string | null;
  channel: Channel | null;
  sentEventId: string | null;
  stage: PersonalChatSetupStage;
  failedStage: ActiveStage | null;
  error: string | null;
};

export type PersonalChatSetupAction =
  | { type: "begin"; requestId: string; prompt: string; agentPubkey: string }
  | { type: "agent-started" }
  | { type: "channel-created"; channel: Channel }
  | { type: "agent-attached" }
  | { type: "sent"; eventId: string }
  | { type: "send-existing"; prompt: string }
  | { type: "failed"; error: string }
  | { type: "retry" }
  | { type: "reset" };

export const INITIAL_PERSONAL_CHAT_SETUP: PersonalChatSetupState = {
  requestId: null,
  prompt: "",
  agentPubkey: null,
  channel: null,
  sentEventId: null,
  stage: "idle",
  failedStage: null,
  error: null,
};

export function reducePersonalChatSetup(
  state: PersonalChatSetupState,
  action: PersonalChatSetupAction,
): PersonalChatSetupState {
  switch (action.type) {
    case "begin":
      return state.stage === "idle"
        ? {
            ...INITIAL_PERSONAL_CHAT_SETUP,
            requestId: action.requestId,
            prompt: action.prompt,
            agentPubkey: action.agentPubkey,
            stage: "starting-agent",
          }
        : state;
    case "agent-started":
      return advance(state, "starting-agent", "creating-channel");
    case "channel-created":
      return state.stage === "creating-channel"
        ? { ...state, channel: action.channel, stage: "attaching-agent" }
        : state;
    case "agent-attached":
      return advance(state, "attaching-agent", "sending");
    case "sent":
      return state.stage === "sending"
        ? {
            ...state,
            sentEventId: action.eventId,
            stage: "ready",
            error: null,
            failedStage: null,
          }
        : state;
    case "send-existing":
      return state.stage === "ready"
        ? {
            ...state,
            prompt: action.prompt,
            sentEventId: null,
            stage: "sending",
            error: null,
            failedStage: null,
          }
        : state;
    case "failed":
      return isActiveStage(state.stage)
        ? {
            ...state,
            failedStage: state.stage,
            stage: "error",
            error: action.error,
          }
        : state;
    case "retry":
      return state.stage === "error" && state.failedStage
        ? { ...state, stage: state.failedStage, failedStage: null, error: null }
        : state;
    case "reset":
      return INITIAL_PERSONAL_CHAT_SETUP;
  }
}

function advance(
  state: PersonalChatSetupState,
  current: ActiveStage,
  next: ActiveStage,
): PersonalChatSetupState {
  return state.stage === current ? { ...state, stage: next } : state;
}

function isActiveStage(stage: PersonalChatSetupStage): stage is ActiveStage {
  return stage !== "idle" && stage !== "ready" && stage !== "error";
}
