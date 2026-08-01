import * as React from "react";
import { Plus } from "lucide-react";

import { cn } from "@/shared/lib/cn";
import { useWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import { buildDraftChat } from "@/features/workspace/model/workspaceChats";
import { AgentTerminalChat } from "@/features/workspace/ui/chat/AgentTerminalChat";
import { WorkspaceHeroOrbLayer } from "@/features/workspace/ui/dashboard/WorkspaceHeroOrbLayer";
import { WorkspaceSurfaceBars } from "@/features/workspace/ui/WorkspaceSurfaceBars";
import { Button } from "@/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";

/**
 * Shared composition for the Home and Spaces dashboards.
 *
 * Both follow the same reference layout — an "Add widget" control top right, a
 * centred title block, the orb stage, large explanatory widgets flanking it,
 * and a compact composer sitting well below. Only the contents differ.
 */
export function WorkspaceDashboardLayout({
  children,
  composer,
  kicker,
  orbTone,
  title,
  subtitle,
  widgetOptions,
}: {
  children: React.ReactNode;
  composer: React.ReactNode;
  kicker: string;
  /** Tint of the travelling hero orb. */
  orbTone: string;
  title: string;
  subtitle?: string;
  widgetOptions: readonly { label: string; hint: string }[];
}) {
  const { pendingChat, activeApp } = useWorkspaceShell();
  const hasChat = pendingChat !== null;
  // A conversation with a connected app beside it is a working surface, not a
  // reading column: it drops the dashboard's centred measure and runs edge to
  // edge, so chat and app each get real room.
  const isWideSurface = hasChat && activeApp !== null;

  return (
    <div
      className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
      data-testid="workspace-dashboard"
    >
      <WorkspaceHeroOrbLayer tone={orbTone}>
        <WorkspaceSurfaceBars showConversationToggle />

        {hasChat ? null : (
          <div className="absolute right-5 top-4 z-30">
            <AddWidgetMenu options={widgetOptions} />
          </div>
        )}

        <div
          className={cn(
            "mx-auto flex w-full min-h-0 flex-1 flex-col pb-8",
            isWideSurface ? "max-w-none px-5" : "max-w-6xl px-8",
            hasChat ? "pt-3" : "pt-10",
          )}
        >
          {/* The conversation takes the dashboard's own body rather than
              covering it, and the composer travels *into* it — one input across
              the whole conversation, mounted inside the chat column so it moves
              with the column when a connected app opens. */}
          {hasChat ? (
            <WorkspaceDashboardChat composer={composer} />
          ) : (
            <>
              {/* Home carries a prompts row Spaces doesn't, so the two never sit
                  at quite the same height — and on a short window, either can
                  run taller than the surface. Both dashboards share this same
                  region so both degrade the same way: it scrolls on its own,
                  `min-h-full` + `justify-center` keeps the header/orb/cards
                  centred exactly as before whenever there's room to spare, and
                  the composer sits fixed below it, so it's never the thing that
                  goes missing. */}
              <div className="min-h-0 flex-1 overflow-y-auto">
                <div className="flex min-h-full flex-col justify-center">
                  <header className="text-center">
                    <p className="text-2xs font-bold uppercase tracking-[0.16em] text-primary/70">
                      {kicker}
                    </p>
                    <h2 className="mt-3 font-serif text-4xl font-medium tracking-tight text-foreground">
                      {title}
                    </h2>
                    {subtitle ? (
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        {subtitle}
                      </p>
                    ) : null}
                  </header>

                  {children}
                </div>
              </div>

              <div className="shrink-0 pt-8">{composer}</div>
            </>
          )}
        </div>
      </WorkspaceHeroOrbLayer>
    </div>
  );
}

/**
 * The conversation panel that opens above the dashboard composer.
 *
 * Sits in the layout flow, not over it: the composer that started the chat
 * stays exactly where it was and remains the only input, so nothing is
 * obscured and the panel keeps a bounded, predictable width.
 */
function WorkspaceDashboardChat({ composer }: { composer: React.ReactNode }) {
  const { pendingChat, endChat, activeApp } = useWorkspaceShell();

  React.useEffect(() => {
    if (!pendingChat) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        endChat();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingChat, endChat]);

  if (!pendingChat) {
    return null;
  }

  return (
    // Deliberately not animated in: an entrance animation starts from
    // invisible, and anything that pauses it (a background window, reduced
    // motion) would leave the panel blank. The movement is carried by the orb
    // flying into the header instead, which starts from a visible state.
    //
    // Wider than the composer below it, which keeps its own size: the panel is
    // the thing being read and worked in, the input is just the input. With a
    // connected app attached the cap comes off entirely and the two panes use
    // the full surface. Applied without a transition on purpose: an interrupted
    // width animation leaves the panel collapsed to a sliver.
    //
    // No frame of its own: the window and the app panel each carry their own
    // surface, and an outer border would box them together into one window.
    <div
      className={cn(
        "mx-auto flex min-h-0 w-full flex-1 flex-col",
        activeApp ? "max-w-none" : "max-w-4xl",
      )}
      data-testid="workspace-chat-panel"
    >
      <AgentTerminalChat
        chat={buildDraftChat(pendingChat.id, pendingChat.prompts)}
        composer={composer}
        onClose={endChat}
        variant="overlay"
      />
    </div>
  );
}

function AddWidgetMenu({
  options,
}: {
  options: readonly { label: string; hint: string }[];
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          className="h-8 gap-1.5 bg-background/80 text-2xs font-bold"
          data-testid="workspace-add-widget"
          size="sm"
          variant="outline"
        >
          <Plus className="size-3" />
          Add widget
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-2xs uppercase tracking-wider text-muted-foreground">
          Add to dashboard
        </DropdownMenuLabel>
        {options.map((option) => (
          <DropdownMenuItem className="flex-col items-start" key={option.label}>
            <span className="text-xs font-semibold">{option.label}</span>
            <span className="text-2xs text-muted-foreground">
              {option.hint}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * A large explanatory dashboard widget — the reference's insight card, never a
 * small KPI chip.
 */
export function WorkspaceInsightCard({
  className,
  eyebrow,
  footer,
  headline,
  icon: Icon,
  body,
  tone = "primary",
}: {
  className?: string;
  eyebrow: string;
  footer: React.ReactNode;
  headline: string;
  icon: React.ComponentType<{ className?: string }>;
  body: string;
  tone?: "primary" | "sky" | "amber" | "emerald";
}) {
  const toneClass = {
    primary: "bg-accent text-accent-foreground",
    sky: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    amber: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    emerald: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  }[tone];

  return (
    <article
      className={cn(
        "w-full rounded-2xl border border-border bg-background/70 p-4 shadow-sm backdrop-blur-sm",
        className,
      )}
      data-testid="workspace-insight-card"
    >
      <div className="flex items-center gap-2 text-2xs font-bold uppercase tracking-wider text-muted-foreground">
        <span
          className={cn("grid size-6 place-items-center rounded-lg", toneClass)}
        >
          <Icon className="size-3" />
        </span>
        {eyebrow}
      </div>
      <h3 className="mt-3 text-sm font-semibold leading-snug text-foreground">
        {headline}
      </h3>
      <p className="mt-1.5 text-2xs leading-relaxed text-muted-foreground">
        {body}
      </p>
      <div className="mt-3 flex items-center border-t border-border pt-2.5 text-2xs text-muted-foreground">
        {footer}
      </div>
    </article>
  );
}
