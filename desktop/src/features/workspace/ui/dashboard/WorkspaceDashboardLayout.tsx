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
  return (
    <div
      className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto"
      data-testid="workspace-dashboard"
    >
      <WorkspaceHeroOrbLayer tone={orbTone}>
        {/* Same light source as Projects, so glass panels here have something
            to refract instead of blurring flat darkness. */}
        <div aria-hidden="true" className="buzz-depth-field" />
        <WorkspaceSurfaceBars showConversationToggle />

        <div className="absolute right-5 top-4 z-30">
          <AddWidgetMenu options={widgetOptions} />
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col px-8 pb-8 pt-10">
          <header className="text-center">
            <p className="text-2xs font-bold uppercase tracking-[0.16em] text-primary/70">
              {kicker}
            </p>
            <h2 className="mt-3 font-serif text-4xl font-medium tracking-tight text-foreground">
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-1.5 text-xs text-muted-foreground">{subtitle}</p>
            ) : null}
          </header>

          {children}

          <div className="mt-auto pt-8">{composer}</div>
        </div>

        <WorkspaceChatOverlay />
      </WorkspaceHeroOrbLayer>
    </div>
  );
}

/**
 * A conversation started from the composer pops over the workspace rather than
 * navigating away: the dashboard stays visible underneath, and the hero orb
 * flies from the centre into the window header (see `WorkspaceHeroOrb`).
 */
function WorkspaceChatOverlay() {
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
    <div
      className="absolute inset-0 z-40 flex justify-center px-6 pb-6 pt-[72px]"
      data-testid="workspace-chat-overlay"
    >
      {/* Deliberately not animated in: an entrance animation starts from
          invisible, and anything that pauses it (a background window, reduced
          motion) would leave the panel blank. The movement is carried by the
          orb flying into the header instead, which starts from a visible
          state. The header's slot is also at its final position from the first
          frame this way, so the orb has a fixed target.

          Width grows when a connected app opens, otherwise the two-pane layout
          inside would be crushed into the conversation's own width. Applied
          without a transition on purpose: an interrupted width animation
          leaves the panel collapsed to a sliver. */}
      <div
        className={cn(
          "flex w-full flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl",
          activeApp ? "max-w-full" : "max-w-[980px]",
        )}
      >
        <AgentTerminalChat
          chat={buildDraftChat(pendingChat.id, pendingChat.prompt)}
          onClose={endChat}
          variant="overlay"
        />
      </div>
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
        // Was bg-card/80 + backdrop-blur-sm, which is translucency without a
        // light source behind it — the exact failure the reference scan found
        // on Revolut. Now the shared glass surface over the depth field.
        "buzz-glass w-full rounded-2xl border-0 p-4 shadow-none",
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
