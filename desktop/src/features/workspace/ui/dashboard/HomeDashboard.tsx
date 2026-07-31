import { useNavigate } from "@tanstack/react-router";
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Command,
  FileText,
  Search,
  Sparkles,
} from "lucide-react";

import { GalaxyOrb } from "@/features/workspace/ui/GalaxyOrb";
import { findWorkspaceAgent } from "@/features/workspace/model/workspaceAgents";
import { WORKSPACE_CHATS } from "@/features/workspace/model/workspaceChats";
import { useWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import {
  HOME_COMPOSER_TOOLS,
  WorkspaceComposer,
} from "@/features/workspace/ui/dashboard/WorkspaceComposer";
import {
  WorkspaceDashboardLayout,
  WorkspaceInsightCard,
} from "@/features/workspace/ui/dashboard/WorkspaceDashboardLayout";

const WIDGET_OPTIONS = [
  { label: "Analytics", hint: "Metrics and trends" },
  { label: "Agent activity", hint: "Runs, status and output" },
  { label: "Tasks", hint: "Approvals and next actions" },
  { label: "Calendar", hint: "Schedule and briefings" },
] as const;

const PROMPTS = [
  {
    icon: Search,
    title: "Research a topic",
    hint: "Let agents search, compare and synthesize sources.",
  },
  {
    icon: FileText,
    title: "Summarize my work",
    hint: "Turn recent activity into decisions and next steps.",
  },
  {
    icon: Command,
    title: "Build something",
    hint: "Work across chat, studio and terminal.",
  },
] as const;

/**
 * Home — the personal command centre.
 *
 * The active agent's orb sits large and centred with the dashboard's widgets
 * arranged around it. There is deliberately no Chat/Canvas switch here: that
 * control is local to a conversation.
 */
export function HomeDashboard() {
  const { activeAgentId } = useWorkspaceShell();
  const navigate = useNavigate();
  const agent = findWorkspaceAgent(activeAgentId);
  const tone = agent?.tone ?? "#9270b7";
  // Sending from the dashboard opens the personal agent conversation rather
  // than Buzz's new-message flow, which belongs to Spaces.
  const openPersonalChat = () =>
    navigate({
      to: "/chats/$chatId",
      params: { chatId: WORKSPACE_CHATS[0].id },
    });

  return (
    <WorkspaceDashboardLayout
      composer={
        <>
          {/* Suggestions sit above the composer, so the input stays the last
              thing before the edge of the surface. */}
          <div className="mx-auto mb-4 grid w-full max-w-2xl grid-cols-3 gap-2.5">
            {PROMPTS.map((prompt) => (
              <button
                className="rounded-xl border border-border bg-card/60 p-3 text-left transition-colors hover:bg-card"
                data-testid="workspace-prompt"
                key={prompt.title}
                onClick={() => void openPersonalChat()}
                type="button"
              >
                <span className="grid size-6 place-items-center rounded-lg bg-accent text-accent-foreground">
                  <prompt.icon className="size-3" />
                </span>
                <b className="mt-2.5 block text-2xs font-semibold text-foreground">
                  {prompt.title}
                </b>
                <span className="text-2xs text-muted-foreground">
                  {prompt.hint}
                </span>
              </button>
            ))}
          </div>
          <WorkspaceComposer
            onSubmit={() => void openPersonalChat()}
            placeholder="Ask anything, start a task, or brief your agents…"
            tools={HOME_COMPOSER_TOOLS}
          />
        </>
      }
      kicker="Personal workspace"
      title="What should we work on?"
      widgetOptions={WIDGET_OPTIONS}
    >
      <div className="mt-8 grid grid-cols-[1fr_auto_1fr] items-center gap-8">
        <div className="flex flex-col gap-3">
          <WorkspaceInsightCard
            body="Three drafts and two agent actions are waiting for your review before they go out."
            eyebrow="Needs attention"
            footer={
              <>
                <span>Oldest waiting 42 min</span>
                <b className="ml-auto font-semibold text-foreground">
                  Review 5 →
                </b>
              </>
            }
            headline="Five actions await approval"
            icon={CheckCircle2}
            tone="amber"
          />
          <WorkspaceInsightCard
            body="The workspace shell and terminal chat both moved forward today across four conversations."
            eyebrow="Project pulse"
            footer={
              <>
                <span>Launch workspace</span>
                <b className="ml-auto font-semibold text-foreground">Open →</b>
              </>
            }
            headline="Launch workspace is your most active project"
            icon={BarChart3}
            tone="sky"
          />
        </div>

        <div className="size-[196px]" data-testid="workspace-hero-orb">
          <GalaxyOrb color={tone} glasses interactive />
        </div>

        <div className="flex flex-col gap-3">
          <WorkspaceInsightCard
            body="Your conductor prepares tomorrow morning's briefing and two scheduled runs overnight."
            eyebrow="Agent activity"
            footer={
              <>
                <span>{agent?.name ?? "Personal Conductor"}</span>
                <b className="ml-auto font-semibold text-foreground">
                  View runs →
                </b>
              </>
            }
            headline="Three automations run before you start tomorrow"
            icon={Sparkles}
          />
          <WorkspaceInsightCard
            body="Two focus blocks are protected this afternoon; one review needs a decision before Friday."
            eyebrow="Calendar"
            footer={
              <>
                <span>Next: 14:30</span>
                <b className="ml-auto font-semibold text-foreground">
                  Open calendar →
                </b>
              </>
            }
            headline="Your afternoon is clear for deep work"
            icon={CalendarDays}
            tone="emerald"
          />
        </div>
      </div>
    </WorkspaceDashboardLayout>
  );
}
