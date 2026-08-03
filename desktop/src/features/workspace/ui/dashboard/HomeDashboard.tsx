import * as React from "react";
import { BarChart3, CalendarDays, CheckCircle2, Sparkles } from "lucide-react";

import { CONDUCTOR_TONE } from "@/features/workspace/model/agentTone";
import { useWorkspaceAgents } from "@/features/workspace/model/useWorkspaceAgents";
import { useWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import {
  HOME_COMPOSER_TOOLS,
  WorkspaceComposer,
} from "@/features/workspace/ui/dashboard/WorkspaceComposer";
import {
  WorkspaceDashboardLayout,
  WorkspaceInsightCard,
} from "@/features/workspace/ui/dashboard/WorkspaceDashboardLayout";
import { WorkspaceOrbSlot } from "@/features/workspace/ui/dashboard/WorkspaceHeroOrbLayer";

/**
 * The dashboard's widgets, off by default — none of them clutter the surface
 * until picked from "Add widget". `left`/`right` is which orb-flanking column
 * a widget lands in when active, so the arrangement stays stable regardless
 * of which subset is on.
 */
const WIDGETS = [
  {
    id: "needs-attention",
    label: "Needs attention",
    hint: "Approvals and next actions",
    column: "left",
    render: (_agentName: string) => (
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
        key="needs-attention"
        tone="amber"
      />
    ),
  },
  {
    id: "project-pulse",
    label: "Project pulse",
    hint: "Recent workspace activity",
    column: "left",
    render: (_agentName: string) => (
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
        key="project-pulse"
        tone="sky"
      />
    ),
  },
  {
    id: "agent-activity",
    label: "Agent activity",
    hint: "Runs, status and output",
    column: "right",
    render: (agentName: string) => (
      <WorkspaceInsightCard
        body="Your conductor prepares tomorrow morning's briefing and two scheduled runs overnight."
        eyebrow="Agent activity"
        footer={
          <>
            <span>{agentName}</span>
            <b className="ml-auto font-semibold text-foreground">
              View runs →
            </b>
          </>
        }
        headline="Three automations run before you start tomorrow"
        icon={Sparkles}
        key="agent-activity"
      />
    ),
  },
  {
    id: "calendar",
    label: "Calendar",
    hint: "Schedule and briefings",
    column: "right",
    render: (_agentName: string) => (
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
        key="calendar"
        tone="emerald"
      />
    ),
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
  const { activeAgentId, pendingChat, sendChatPrompt, isChatExpanded } =
    useWorkspaceShell();
  const { agents, conductor } = useWorkspaceAgents();
  const agent = agents.find((entry) => entry.id === activeAgentId) ?? conductor;
  const tone = agent?.tone ?? CONDUCTOR_TONE;
  const [composerValue, setComposerValue] = React.useState("");

  // Empty by default — a widget only shows up once picked from "Add widget".
  const [activeWidgetIds, setActiveWidgetIds] = React.useState<
    readonly string[]
  >([]);
  const toggleWidget = (id: string) =>
    setActiveWidgetIds((current) =>
      current.includes(id)
        ? current.filter((entry) => entry !== id)
        : [...current, id],
    );
  const activeWidgets = WIDGETS.filter((widget) =>
    activeWidgetIds.includes(widget.id),
  );

  // The conversation opens above this composer instead of navigating away, and
  // the composer keeps feeding it — so the dashboard stays in place and the
  // hero orb can fly into the window header.
  const openPersonalChat = (prompt: string) => {
    if (agent) {
      return sendChatPrompt(prompt, agent);
    }
    return false;
  };

  return (
    <WorkspaceDashboardLayout
      composer={
        <WorkspaceComposer
          onSubmit={openPersonalChat}
          onValueChange={setComposerValue}
          placeholder={
            pendingChat
              ? `Message ${agent?.name ?? "your agent"} …`
              : "Ask anything, start a task, or brief your agents…"
          }
          tools={HOME_COMPOSER_TOOLS}
          value={composerValue}
          wide={Boolean(pendingChat) && isChatExpanded}
        />
      }
      kicker="Personal workspace"
      orbTone={tone}
      title="What should we work on?"
      widgetOptions={WIDGETS.map((widget) => ({
        id: widget.id,
        label: widget.label,
        hint: widget.hint,
        active: activeWidgetIds.includes(widget.id),
        onToggle: () => toggleWidget(widget.id),
      }))}
    >
      <div className="mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-6">
        <div className="flex flex-col gap-3">
          {activeWidgets
            .filter((widget) => widget.column === "left")
            .map((widget) => widget.render(agent?.name ?? "Conductor"))}
        </div>

        {/* Sized to Spaces' orbit zone (150px), which is the composition this
            dashboard shares a layout with — a taller solo orb read as
            top-heavy next to it. */}
        <WorkspaceOrbSlot
          className="size-[150px]"
          id="dashboard"
          testId="workspace-hero-orb"
        />

        <div className="flex flex-col gap-3">
          {activeWidgets
            .filter((widget) => widget.column === "right")
            .map((widget) => widget.render(agent?.name ?? "Conductor"))}
        </div>
      </div>
    </WorkspaceDashboardLayout>
  );
}
