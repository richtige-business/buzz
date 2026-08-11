import * as React from "react";
import type { ReactNode } from "react";
import {
  FileText,
  Maximize2,
  Minimize2,
  PenLine,
  Search,
  Users,
} from "lucide-react";
import { MembersSidebar } from "@/features/channels/ui/MembersSidebar";

import { cn } from "@/shared/lib/cn";
import { GalaxyOrb } from "@/features/workspace/ui/GalaxyOrb";
import { CONDUCTOR_TONE } from "@/features/workspace/model/agentTone";
import { useWorkspaceAgents } from "@/features/workspace/model/useWorkspaceAgents";
import { usePersonalConversationPromotion } from "@/features/workspace/model/usePersonalConversationPromotion";
import { selectVisibleLiveItems } from "@/features/workspace/model/agentConversationTimeline";
import { useAgentTranscript } from "@/features/agents/ui/useObserverEvents";
import { useActiveAgentTurns } from "@/features/agents/activeAgentTurnsStore";
import type { TranscriptItem } from "@/features/agents/ui/agentSessionTypes";
import {
  useChannelMessagesQuery,
  useChannelSubscription,
} from "@/features/messages/hooks";
import type { Channel, RelayEvent } from "@/shared/api/types";
import { useIdentityQuery } from "@/shared/api/hooks";
import { KIND_AGENT_TOOL_ACTIVITY } from "@/shared/constants/kinds";
import { useOptionalWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import {
  HOME_COMPOSER_TOOLS as CHAT_COMPOSER_TOOLS,
  WorkspaceComposer,
} from "@/features/workspace/ui/dashboard/WorkspaceComposer";
import { WorkspaceOrbSlot } from "@/features/workspace/ui/dashboard/WorkspaceHeroOrbLayer";
import { WorkspaceAppPanel } from "@/features/workspace/ui/WorkspaceAppPanel";
import {
  CONVERSATION_PANEL_CLASS,
  FLOATING_COMPOSER_WIDTH_CLASS,
} from "@/features/workspace/ui/conversationFrame";
import { WorkspaceCanvasBody } from "@/features/workspace/ui/WorkspaceCanvas";
import { WorkspaceSurfaceBars } from "@/features/workspace/ui/WorkspaceSurfaceBars";
import {
  WorkspaceWindowAction,
  WorkspaceWindowActions,
} from "@/features/workspace/ui/conversation/WorkspaceWindowActions";

/**
 * The personal agent conversation, built from the terminal node-view design
 * bundle (`cortex/.../design/terminal-nocturne`).
 *
 * Structural decisions carried over from that spec:
 * - the agent's orb and name sit in the window header, with the Browser,
 *   Studio, Terminal and Settings buttons top right;
 * - the chat history floats directly on the surface — only the user message is
 *   bubbled, the agent's prose is not;
 * - the composer floats BELOW the window, detached from it;
 * - tool calls render as blocks, never as raw text.
 *
 * Colour comes from Buzz tokens rather than the prototype's fixed palette, so
 * the surface reads as Nocturne in the dark theme and Daylight in the light one.
 */
export function AgentTerminalChat({
  chat,
  channel = null,
  composer,
  variant = "page",
  onClose,
  onSend,
}: {
  /** Temporary view state while the real channel is being created. */
  chat?: { agentId?: string; turns?: readonly ChatTurn[] };
  /** A real personal-agent channel. Fixture turns remain route-only fallback. */
  channel?: Channel | null;
  /**
   * The input to mount below the window instead of this component's own. The
   * dashboard owns its composer across the whole conversation, but the composer
   * still has to live *inside* the chat column so it shifts left with it when a
   * connected app opens — hence handing the node down rather than placing it
   * around this component. `page` conversations pass nothing and get their own.
   */
  composer?: ReactNode;
  /**
   * `page` fills the surface and carries its own bars — a conversation opened
   * from Recent chats. `overlay` pops over the workspace: narrower, full
   * height, and without bars, because the surface underneath already has them.
   */
  variant?: "page" | "overlay";
  onClose?: () => void;
  onSend?: (content: string) => Promise<boolean>;
}) {
  const shell = useOptionalWorkspaceShell();
  const identityQuery = useIdentityQuery();
  const { agents } = useWorkspaceAgents();
  const agent = agents.find((entry) => entry.id === chat?.agentId);
  const tone = agent?.tone ?? CONDUCTOR_TONE;
  const isCanvas = shell?.conversationMode === "canvas";
  const isOverlay = variant === "overlay";
  const [membersOpen, setMembersOpen] = React.useState(false);
  usePersonalConversationPromotion(channel);
  const activeTurns = useActiveAgentTurns(agent?.pubkey);
  const isTurnRunning = React.useMemo(
    () =>
      Boolean(channel) &&
      activeTurns.some((turn) => turn.channelId === channel?.id),
    [activeTurns, channel],
  );
  const liveTranscript = useAgentTranscript(Boolean(channel), agent?.pubkey);
  const liveItems = React.useMemo(
    () =>
      liveTranscript.filter(
        (item) =>
          item.channelId === channel?.id &&
          (item.type === "tool" ||
            (item.type === "message" && item.role === "assistant")),
      ),
    [channel?.id, liveTranscript],
  );
  useChannelSubscription(channel);
  const messagesQuery = useChannelMessagesQuery(channel);
  const turns = React.useMemo<readonly ChatTurn[]>(() => {
    if (!channel) {
      return chat?.turns ?? [];
    }
    const agentPubkey = agent?.pubkey.toLowerCase();
    return (messagesQuery.data ?? [])
      .filter((event) => isRenderableChatMessage(event))
      .map((event) =>
        event.pubkey.toLowerCase() === agentPubkey
          ? {
              role: "agent" as const,
              blocks: [{ kind: "text" as const, text: event.content }],
            }
          : { role: "user" as const, text: event.content },
      );
  }, [agent?.pubkey, channel, chat?.turns, messagesQuery.data]);
  const durableToolActivities = React.useMemo(
    () =>
      (messagesQuery.data ?? [])
        .filter((event) => event.kind === KIND_AGENT_TOOL_ACTIVITY)
        .map(parseDurableToolActivity)
        .filter(
          (activity): activity is DurableToolActivity => activity !== null,
        ),
    [messagesQuery.data],
  );
  const visibleLiveItems = React.useMemo(
    () =>
      selectVisibleLiveItems(
        liveItems,
        new Set(durableToolActivities.map((activity) => activity.toolCallId)),
        isTurnRunning,
      ),
    [durableToolActivities, isTurnRunning, liveItems],
  );

  return (
    <div
      className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
      data-testid="agent-terminal-chat"
    >
      {isOverlay ? null : <WorkspaceSurfaceBars showConversationToggle />}

      {/* Fills the available surface: the window grows with the pane and the
          history scrolls inside it, rather than the whole column scrolling. */}
      <div
        className={cn(
          "flex h-full min-h-0 w-full flex-col px-3 pb-4 pt-2",
          isOverlay && "px-0 pb-0 pt-0",
        )}
      >
        {isCanvas ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <WorkspaceCanvasBody />
          </div>
        ) : null}

        {/* Two-pane layout, verbatim from the design bundle: the chat column
            narrows to flex .85 and the app panel takes flex 1.35 beside it with
            12px of air. The panel runs the full height of the row, so it
            reaches past the composer exactly as the bundle's `panelH = h + 76`
            does — no overlay, no covering the conversation. */}
        <div className={cn("flex min-h-0 flex-1 gap-3", isCanvas && "hidden")}>
          {/* flex-grow below 1 only makes sense against the panel; on its own
              the column must fill the surface, not 85% of it. */}
          <div
            className={cn(
              "flex min-h-0 min-w-0 flex-col",
              shell?.activeApp ? "flex-[0.85]" : "flex-1",
              "relative",
            )}
          >
            {/* The conversation, flat on the workspace background — see
                `conversationFrame.ts` for why it is no longer a card. */}
            <section
              className={cn(CONVERSATION_PANEL_CLASS, "overflow-hidden")}
            >
              {/* The agent's identity lives in the window header itself, so the
                  window can use the full height of the surface. */}
              {/* No traffic lights: the window cannot be closed, so controls
                  that lead nowhere would only be decoration. The identity sits
                  flush left instead. */}
              <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border px-4">
                {/* Only the dashboard's overlay panel needs to grow — the page
                    route already fills the surface on its own, so toggling
                    there would have nothing to do. */}
                {isOverlay && shell ? (
                  <WorkspaceWindowAction
                    icon={shell.isChatExpanded ? Minimize2 : Maximize2}
                    isActive={shell.isChatExpanded}
                    label={shell.isChatExpanded ? "Collapse" : "Expand"}
                    onSelect={shell.toggleChatExpanded}
                  />
                ) : null}
                {/* In overlay mode this is the landing slot for the orb flying
                    in from the dashboard; otherwise the chat draws its own. */}
                {isOverlay ? (
                  <WorkspaceOrbSlot className="size-9 shrink-0" id="chat" />
                ) : (
                  <div className="size-9 shrink-0">
                    <GalaxyOrb color={tone} />
                  </div>
                )}
                <h2 className="truncate text-lg font-semibold text-foreground">
                  {agent?.name ?? "Agent"}
                </h2>
                <div className="ml-auto">
                  <div className="flex items-center gap-1.5">
                    {channel ? (
                      <WorkspaceWindowAction
                        icon={Users}
                        isActive={membersOpen}
                        label="Members"
                        onSelect={() => setMembersOpen(true)}
                      />
                    ) : null}
                    <WorkspaceWindowActions onClose={onClose} />
                  </div>
                </div>
              </header>

              {/* The history scrolls within the frame, not the page. The tall
                  bottom pad is the floating composer's clearance — without it
                  the bar sits on top of the last message. */}
              <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-7 pt-7 pb-44">
                {turns.map((turn, index) =>
                  turn.role === "user" ? (
                    <p
                      className="ml-auto max-w-[78%] rounded-2xl bg-muted px-4 py-3 text-xs leading-relaxed text-foreground"
                      data-testid="terminal-user-message"
                      // biome-ignore lint/suspicious/noArrayIndexKey: fixture turns are static and ordered
                      key={index}
                    >
                      {turn.text}
                    </p>
                  ) : (
                    // biome-ignore lint/suspicious/noArrayIndexKey: fixture turns are static and ordered
                    <div className="flex flex-col gap-3.5" key={index}>
                      <p className="flex items-center gap-1.5 font-mono text-2xs uppercase tracking-wider text-muted-foreground">
                        <span
                          aria-hidden
                          className="size-1.5 rounded-full"
                          style={{ backgroundColor: tone }}
                        />
                        {agent?.name ?? "Agent"}
                      </p>
                      {turn.blocks.map((block, blockIndex) =>
                        block.kind === "text" ? (
                          <p
                            className="text-xs leading-relaxed text-foreground"
                            // biome-ignore lint/suspicious/noArrayIndexKey: fixture blocks are static and ordered
                            key={blockIndex}
                          >
                            {block.text}
                          </p>
                        ) : (
                          <ToolCallBlock
                            block={block}
                            // biome-ignore lint/suspicious/noArrayIndexKey: fixture blocks are static and ordered
                            key={blockIndex}
                          />
                        ),
                      )}
                    </div>
                  ),
                )}
                {channel && messagesQuery.isLoading ? (
                  <p className="text-xs text-muted-foreground">
                    Loading messages…
                  </p>
                ) : null}
                {channel && messagesQuery.isError ? (
                  <p className="text-xs text-destructive">
                    Could not load this conversation.
                  </p>
                ) : null}
                {visibleLiveItems.map((item) => (
                  <LiveAgentActivity item={item} key={item.id} />
                ))}
                {durableToolActivities.map((activity) => (
                  <div
                    className="rounded-xl border border-border bg-muted/40 p-3 text-xs"
                    data-testid="terminal-durable-tool-call"
                    key={activity.toolCallId}
                  >
                    <p className="font-medium text-foreground">
                      {activity.title}
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      {activity.status}
                    </p>
                    {activity.result ? (
                      <p className="mt-2 whitespace-pre-wrap text-muted-foreground">
                        {activity.result}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>

            {/* Composer — floating OVER the conversation, inside the chat
                column. Being in the column is what makes it travel: opening a
                connected app narrows the column to flex .85 and the bar moves
                left with it, while the app panel beside it keeps the full
                height of the row.

                `pointer-events-none` on the layer, `auto` on the bar itself:
                the strip either side of a narrowed bar must not swallow
                clicks meant for the messages behind it.

                An overlay conversation is driven by the dashboard's own
                composer, handed down as a node — mounting a second field here
                would stack two inputs and make typing ambiguous. */}
            {isOverlay && !composer ? null : (
              <div
                className="pointer-events-none absolute inset-x-0 bottom-4 z-40 px-4"
                data-testid="terminal-composer-layer"
              >
                <div
                  className={cn(
                    FLOATING_COMPOSER_WIDTH_CLASS,
                    "pointer-events-auto",
                  )}
                >
                  {isOverlay ? (
                    composer
                  ) : (
                    <WorkspaceComposer
                      onSubmit={onSend}
                      placeholder={`Message ${agent?.name ?? "your agent"} …`}
                      testId="terminal-composer"
                      tools={CHAT_COMPOSER_TOOLS}
                    />
                  )}
                </div>
              </div>
            )}
          </div>

          {/* The app panel — a sibling card, never an overlay. */}
          {shell?.activeApp ? (
            <WorkspaceAppPanel
              app={shell.activeApp}
              onClose={() => shell.setActiveApp(null)}
            />
          ) : null}
        </div>
      </div>
      <MembersSidebar
        channel={channel}
        currentPubkey={identityQuery.data?.pubkey}
        open={membersOpen}
        onOpenChange={setMembersOpen}
      />
    </div>
  );
}

function LiveAgentActivity({ item }: { item: TranscriptItem }) {
  if (item.type === "tool") {
    return (
      <div
        className="rounded-xl border border-border bg-muted/40 p-3 text-xs"
        data-testid="terminal-live-tool-call"
      >
        <p className="font-medium text-foreground">{item.title}</p>
        <p className="mt-1 text-muted-foreground">
          {item.status === "executing" ? "Running…" : item.status}
        </p>
        {item.result ? (
          <p className="mt-2 whitespace-pre-wrap text-muted-foreground">
            {item.result}
          </p>
        ) : null}
      </div>
    );
  }

  if (item.type === "message" && item.role === "assistant" && item.text) {
    return (
      <p
        className="text-xs leading-relaxed text-foreground"
        data-testid="terminal-token-stream"
      >
        {item.text}
      </p>
    );
  }

  return null;
}

function isRenderableChatMessage(event: RelayEvent): boolean {
  // The channel window can contain metadata and ephemeral observer records;
  // this focused surface shows only authored prose. Durable tool activity is
  // merged as a dedicated block by AgentConversationTimeline in the next step.
  return (
    event.content.trim().length > 0 && (event.kind === 1 || event.kind === 9)
  );
}

type DurableToolActivity = {
  toolCallId: string;
  title: string;
  status: string;
  result: string;
};

type ChatToolCall =
  | {
      kind: "search";
      title: string;
      meta: string;
      duration: string;
      sources: readonly string[];
      extraSources?: number;
    }
  | {
      kind: "edit";
      title: string;
      added: number;
      removed: number;
      diff: readonly { sign: "+" | "-"; code: string }[];
    }
  | { kind: "document"; title: string; meta: string };

type ChatTurn =
  | { role: "user"; text: string }
  | {
      role: "agent";
      blocks: readonly (ChatToolCall | { kind: "text"; text: string })[];
    };

function parseDurableToolActivity(
  event: RelayEvent,
): DurableToolActivity | null {
  try {
    const value = JSON.parse(event.content) as Partial<DurableToolActivity>;
    if (
      typeof value.toolCallId !== "string" ||
      typeof value.title !== "string" ||
      typeof value.status !== "string" ||
      typeof value.result !== "string"
    ) {
      return null;
    }
    return value as DurableToolActivity;
  } catch {
    return null;
  }
}

/** Tool calls render as blocks — never as raw text. */
function ToolCallBlock({ block }: { block: ChatToolCall }) {
  if (block.kind === "search") {
    return (
      <div
        className="rounded-xl border border-border bg-muted/40 p-3"
        data-testid="terminal-tool-call"
      >
        <div className="flex items-center gap-2">
          <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-background text-muted-foreground">
            <Search className="size-3" />
          </span>
          <span className="text-2xs font-semibold text-foreground">
            {block.title}
          </span>
          <span className="text-2xs text-muted-foreground">· {block.meta}</span>
          <span className="ml-auto font-mono text-2xs text-muted-foreground">
            {block.duration}
          </span>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {block.sources.map((source) => (
            <span
              className="rounded-md bg-background px-1.5 py-1 font-mono text-3xs text-muted-foreground"
              key={source}
            >
              {source}
            </span>
          ))}
          {block.extraSources ? (
            <span className="rounded-md bg-background px-1.5 py-1 font-mono text-3xs text-muted-foreground">
              +{block.extraSources}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  if (block.kind === "edit") {
    return (
      <div
        className="overflow-hidden rounded-xl border border-border bg-muted/40"
        data-testid="terminal-tool-call"
      >
        <div className="flex items-center gap-2 p-3">
          <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-background text-muted-foreground">
            <PenLine className="size-3" />
          </span>
          <span className="text-2xs font-semibold text-foreground">
            {block.title}
          </span>
          <span className="ml-auto font-mono text-2xs">
            <span className="text-emerald-600 dark:text-emerald-400">
              +{block.added}
            </span>{" "}
            <span className="text-rose-600 dark:text-rose-400">
              −{block.removed}
            </span>
          </span>
        </div>
        <div className="border-t border-border font-mono text-3xs">
          {block.diff.map((line) => (
            <div
              className={cn(
                "flex gap-2 px-3 py-1.5",
                line.sign === "+"
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "bg-rose-500/10 text-rose-700 dark:text-rose-300",
              )}
              key={line.code}
            >
              <span aria-hidden className="select-none opacity-70">
                {line.sign}
              </span>
              <code className="whitespace-pre-wrap break-all">{line.code}</code>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 p-3"
      data-testid="terminal-tool-call"
    >
      <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-background text-muted-foreground">
        <FileText className="size-3" />
      </span>
      <span className="text-2xs font-semibold text-foreground">
        {block.title}
      </span>
      <span className="ml-auto font-mono text-2xs text-muted-foreground">
        {block.meta}
      </span>
    </div>
  );
}
