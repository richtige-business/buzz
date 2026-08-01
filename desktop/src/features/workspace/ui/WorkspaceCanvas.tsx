import { Bot, MessageSquare, PenTool, Users } from "lucide-react";

import { GalaxyOrb } from "@/features/workspace/ui/GalaxyOrb";
import { useWorkspaceAgents } from "@/features/workspace/model/useWorkspaceAgents";
import { ConversationModeToggle } from "@/features/workspace/ui/ConversationModeToggle";

/**
 * The canvas paired with a conversation — the cooperative work surface where
 * the conductor and its agents lay out shared intent, alongside the chat.
 *
 * This is the presentational first slice: the node lanes render from the agent
 * roster, and wiring them to real run/activity events is the follow-up.
 */
const LANES = [
  {
    id: "intent",
    title: "Shared intent",
    icon: Users,
    body: "Keep private councils inside Spaces and make the shared resources context-aware.",
  },
  {
    id: "chat",
    title: "Conversation",
    icon: MessageSquare,
    body: "Three agents contributed positions; one naming conflict is still open.",
  },
  {
    id: "studio",
    title: "Studio",
    icon: PenTool,
    body: "Information architecture draft with the Home → Spaces transition mapped out.",
  },
] as const;

export function WorkspaceCanvas() {
  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-muted/25"
      data-testid="workspace-canvas"
    >
      {/* Carries the Chat/Canvas toggle itself: Buzz's chat header is not
          mounted in canvas mode, so this is the only way back. */}
      <header className="sticky top-0 z-10 flex h-[52px] shrink-0 items-center px-5">
        <div className="ml-auto">
          <ConversationModeToggle />
        </div>
      </header>

      <WorkspaceCanvasBody />
    </div>
  );
}

/**
 * The canvas content without its own header — used where the conversation
 * already carries the Chat/Canvas switch (the personal agent terminal).
 */
export function WorkspaceCanvasBody() {
  const { agents } = useWorkspaceAgents();

  return (
    <div className="w-full" data-testid="workspace-canvas-body">
      <div className="mx-auto w-full max-w-4xl">
        <div className="mb-5 flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-lg bg-accent text-accent-foreground">
            <Bot className="size-3.5" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Conversation canvas
            </h3>
            <p className="text-2xs text-muted-foreground">
              The cooperative surface for this conversation.
            </p>
          </div>
          <div className="ml-auto flex items-center -space-x-2">
            {agents.slice(0, 4).map((agent) => (
              <span
                className="size-6 rounded-full ring-2 ring-background"
                key={agent.id}
                title={agent.name}
              >
                <GalaxyOrb color={agent.tone} />
              </span>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          {LANES.map((lane) => (
            <article
              className="rounded-2xl border border-border bg-background p-4"
              key={lane.id}
            >
              <div className="flex items-center gap-2 text-2xs font-bold uppercase tracking-wider text-muted-foreground">
                <lane.icon className="size-3.5" />
                {lane.title}
              </div>
              <p className="mt-2.5 text-2xs leading-relaxed text-muted-foreground">
                {lane.body}
              </p>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
