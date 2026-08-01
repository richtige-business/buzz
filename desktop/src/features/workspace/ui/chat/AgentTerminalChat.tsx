import type * as React from "react";
import {
  FileText,
  Globe,
  PenLine,
  Search,
  Settings2,
  Terminal as TerminalIcon,
  X,
} from "lucide-react";

import { useAppNavigation } from "@/app/navigation/useAppNavigation";
import { cn } from "@/shared/lib/cn";
import { GalaxyOrb } from "@/features/workspace/ui/GalaxyOrb";
import { CONDUCTOR_TONE } from "@/features/workspace/model/agentTone";
import { useWorkspaceAgents } from "@/features/workspace/model/useWorkspaceAgents";
import type {
  ChatToolCall,
  WorkspaceChat,
} from "@/features/workspace/model/workspaceChats";
import { useOptionalWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import {
  HOME_COMPOSER_TOOLS as CHAT_COMPOSER_TOOLS,
  WorkspaceComposer,
} from "@/features/workspace/ui/dashboard/WorkspaceComposer";
import { WorkspaceOrbSlot } from "@/features/workspace/ui/dashboard/WorkspaceHeroOrbLayer";
import { WorkspaceAppPanel } from "@/features/workspace/ui/WorkspaceAppPanel";
import { WorkspaceCanvasBody } from "@/features/workspace/ui/WorkspaceCanvas";
import { WorkspaceSurfaceBars } from "@/features/workspace/ui/WorkspaceSurfaceBars";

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
/** The surfaces the window opens beside the conversation. */
const WINDOW_APPS = [
  { id: "browser", label: "Browser", icon: Globe },
  { id: "studio", label: "Studio", icon: PenLine },
  { id: "terminal", label: "Terminal", icon: TerminalIcon },
] as const;

export function AgentTerminalChat({
  chat,
  variant = "page",
  onClose,
}: {
  chat: WorkspaceChat;
  /**
   * `page` fills the surface and carries its own bars — a conversation opened
   * from Recent chats. `overlay` pops over the workspace: narrower, full
   * height, and without bars, because the surface underneath already has them.
   */
  variant?: "page" | "overlay";
  onClose?: () => void;
}) {
  const shell = useOptionalWorkspaceShell();
  const { goSettings } = useAppNavigation();
  const { agents } = useWorkspaceAgents();
  const agent = agents.find((entry) => entry.id === chat.agentId);
  const tone = agent?.tone ?? CONDUCTOR_TONE;
  const isCanvas = shell?.conversationMode === "canvas";
  const isOverlay = variant === "overlay";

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
            )}
          >
            {/* The window. */}
            <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
              {/* The agent's identity lives in the window header itself, so the
                  window can use the full height of the surface. */}
              {/* No traffic lights: the window cannot be closed, so controls
                  that lead nowhere would only be decoration. The identity sits
                  flush left instead. */}
              <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border px-4">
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
                <div className="ml-auto flex items-center gap-1.5">
                  {WINDOW_APPS.map((entry) => (
                    <WindowAction
                      icon={entry.icon}
                      isActive={shell?.activeApp === entry.id}
                      key={entry.id}
                      label={entry.label}
                      onSelect={() =>
                        shell?.setActiveApp(
                          shell.activeApp === entry.id ? null : entry.id,
                        )
                      }
                    />
                  ))}
                  <WindowAction
                    icon={Settings2}
                    isActive={false}
                    label="Settings"
                    onSelect={() => void goSettings()}
                  />
                  {onClose ? (
                    <WindowAction
                      icon={X}
                      isActive={false}
                      label="Close"
                      onSelect={onClose}
                    />
                  ) : null}
                </div>
              </header>

              {/* The history scrolls within the window, not the page. */}
              <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-7 py-7">
                {chat.turns.map((turn, index) =>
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
              </div>
            </section>

            {/* Composer — detached below the window, and the same component
            the dashboard uses, so the project/plugins/agent-team context row
            comes with it. */}
            <div className="mt-[22px] shrink-0">
              <WorkspaceComposer
                className="max-w-none"
                placeholder={`Message ${agent?.name ?? "your agent"} …`}
                testId="terminal-composer"
                tools={CHAT_COMPOSER_TOOLS}
              />
            </div>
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
    </div>
  );
}

function WindowAction({
  icon: Icon,
  isActive,
  label,
  onSelect,
}: {
  icon: React.ComponentType<{ className?: string }>;
  isActive: boolean;
  label: string;
  onSelect: () => void;
}) {
  return (
    <button
      aria-label={label}
      aria-pressed={isActive}
      className={cn(
        "grid size-7 place-items-center rounded-lg border transition-colors",
        isActive
          ? "border-primary/40 bg-primary/10 text-primary"
          : "border-border text-muted-foreground hover:text-foreground",
      )}
      data-testid={`terminal-open-${label.toLowerCase()}`}
      onClick={onSelect}
      type="button"
    >
      <Icon className="size-3.5" />
    </button>
  );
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
