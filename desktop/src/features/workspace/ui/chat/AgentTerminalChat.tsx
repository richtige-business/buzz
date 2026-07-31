import type * as React from "react";
import { ArrowUp, FileText, Globe, PenLine, Plus, Search } from "lucide-react";

import { cn } from "@/shared/lib/cn";
import { GalaxyOrb } from "@/features/workspace/ui/GalaxyOrb";
import { findWorkspaceAgent } from "@/features/workspace/model/workspaceAgents";
import type {
  ChatToolCall,
  WorkspaceChat,
} from "@/features/workspace/model/workspaceChats";
import { useOptionalWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import { ConversationModeToggle } from "@/features/workspace/ui/ConversationModeToggle";
import { WorkspaceAppPanel } from "@/features/workspace/ui/WorkspaceAppPanel";
import { WorkspaceCanvasBody } from "@/features/workspace/ui/WorkspaceCanvas";

/**
 * The personal agent conversation, built from the terminal node-view design
 * bundle (`cortex/.../design/terminal-nocturne`).
 *
 * Structural decisions carried over verbatim from that spec:
 * - orb, name and status float ABOVE the window's top edge, outside the frame;
 * - the window has traffic-light controls, a monospace `agent://` title and the
 *   Browser/Studio buttons top right;
 * - the chat history floats directly on the surface — only the user message is
 *   bubbled, the agent's prose is not;
 * - the composer floats BELOW the window, detached from it;
 * - tool calls render as blocks, never as raw text.
 *
 * Colour comes from Buzz tokens rather than the prototype's fixed palette, so
 * the surface reads as Nocturne in the dark theme and Daylight in the light one.
 */
export function AgentTerminalChat({ chat }: { chat: WorkspaceChat }) {
  const shell = useOptionalWorkspaceShell();
  const agent = findWorkspaceAgent(chat.agentId);
  const tone = agent?.tone ?? "#9270b7";
  const slug = chat.agentId.replace(/[^a-z0-9-]/gi, "-");
  const isCanvas = shell?.conversationMode === "canvas";

  return (
    <div
      className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto"
      data-testid="agent-terminal-chat"
    >
      <div className="mx-auto flex w-full max-w-4xl flex-col px-8 pb-24 pt-16">
        {/* Floating identity — above the window, outside the frame. */}
        <div className="mb-4 flex items-center gap-3 pl-1">
          <div className="size-11 shrink-0">
            <GalaxyOrb color={tone} />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-foreground">
              {agent?.name ?? "Agent"}
            </h2>
            <p className="flex items-center gap-1.5 font-mono text-2xs text-muted-foreground">
              <span
                aria-hidden
                className="size-1.5 rounded-full"
                style={{ backgroundColor: tone }}
              />
              {chat.status}
            </p>
          </div>
          {/* Every personal chat has its own canvas; the switch sits with the
              conversation's identity, keeping the window chrome faithful to the
              design bundle. */}
          <div className="ml-auto">
            <ConversationModeToggle />
          </div>
        </div>

        {isCanvas ? <WorkspaceCanvasBody /> : null}

        {/* The window. */}
        <section
          className={cn(
            "overflow-hidden rounded-2xl border border-border bg-card shadow-2xl",
            isCanvas && "hidden",
          )}
        >
          <header className="flex h-11 shrink-0 items-center gap-3 border-b border-border px-4">
            <span aria-hidden className="flex items-center gap-1.5">
              <i className="size-2.5 rounded-full bg-[#fa605c]" />
              <i className="size-2.5 rounded-full bg-[#f9bd45]" />
              <i className="size-2.5 rounded-full bg-[#56c84f]" />
            </span>
            <span className="truncate font-mono text-2xs text-muted-foreground">
              agent://{slug}
            </span>
            <div className="ml-auto flex items-center gap-1.5">
              <WindowAction
                icon={Globe}
                isActive={shell?.activeApp === "browser"}
                label="Browser"
                onSelect={() =>
                  shell?.setActiveApp(
                    shell.activeApp === "browser" ? null : "browser",
                  )
                }
              />
              <WindowAction
                icon={PenLine}
                isActive={shell?.activeApp === "studio"}
                label="Studio"
                onSelect={() =>
                  shell?.setActiveApp(
                    shell.activeApp === "studio" ? null : "studio",
                  )
                }
              />
            </div>
          </header>

          <div className="flex flex-col gap-5 px-6 py-7">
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

        {/* Composer — floats below the window, detached from it, and stays in
            place across Chat and Canvas. */}
        <div className="mt-[22px] flex items-center gap-3 rounded-full border border-border bg-card/90 px-4 py-2.5 shadow-lg backdrop-blur-sm">
          <button
            aria-label="Add context"
            className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
            type="button"
          >
            <Plus className="size-4" />
          </button>
          <input
            className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-hidden placeholder:text-muted-foreground"
            data-testid="terminal-composer"
            placeholder={`Message ${agent?.name ?? "your agent"} …`}
          />
          <kbd className="hidden shrink-0 rounded-md border border-border px-1.5 py-0.5 font-mono text-3xs text-muted-foreground sm:block">
            ⌘K
          </kbd>
          <button
            aria-label="Send"
            className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90"
            type="button"
          >
            <ArrowUp className="size-4" />
          </button>
        </div>
      </div>

      <WorkspaceAppPanel />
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
