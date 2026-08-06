import * as React from "react";
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Command,
  FileText,
  Search,
  Sparkles,
} from "lucide-react";

import { useProfileQuery } from "@/features/profile/hooks";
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
            <b className="ml-auto font-semibold text-foreground">Review 5 →</b>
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
            <b className="ml-auto font-semibold text-foreground">View runs →</b>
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
 * Cold-start suggestions. They name the three things the workspace is for, so
 * an empty dashboard proposes work instead of waiting for it — and they stand
 * down once a conversation exists, since by then the composer has a subject.
 */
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
 * Greeting by time of day.
 *
 * Every reference in the scan opens with the user's name and a sentence of
 * state — Midday's "Good morning, Sam" over the balance, Copilot's "Nice to
 * see you, Alex". What none of them has is a presence: they greet in text, and
 * nobody is there. Here the orb is already breathing when the screen arrives,
 * so its rate reports whether work happened overnight before a word is read.
 * The sentence names what the breath cannot: which work, and how much.
 */
function greetingForHour(hour: number): string {
  if (hour < 5) return "Still up";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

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
  // The greeting addresses the person, not the agent. Reading agent.name here
  // would have produced "Good morning, Conductor" — greeting the workspace on
  // the user's behalf.
  const profileQuery = useProfileQuery();
  // A user with no profile name falls back to their npub, and "Good morning,
  // npub1abc…" is worse than no name at all — so a key is treated as absent.
  const profileName = profileQuery.data?.displayName?.trim() ?? "";
  const firstName = /^npub1/i.test(profileName)
    ? ""
    : (profileName.split(/\s+/)[0] ?? "");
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
        <>
          {/* Suggestions sit above the composer, so the input stays the last
              thing before the edge of the surface. They stand down once a
              conversation exists — by then the composer has a subject and the
              suggestions would only compete with it. */}
          {pendingChat ? null : (
            <div className="mx-auto mb-4 grid w-full max-w-2xl grid-cols-3 gap-2.5">
              {PROMPTS.map((prompt) => (
                <button
                  className="buzz-glass buzz-glass-interactive buzz-press buzz-press-surface rounded-xl border-0 p-3 text-left"
                  data-testid="workspace-prompt"
                  key={prompt.title}
                  onClick={() => openPersonalChat(prompt.title)}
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
          )}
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
        </>
      }
      kicker="Personal workspace"
      orbTone={tone}
      subtitle="Three automations ran overnight and five actions are waiting for you."
      title={
        firstName
          ? `${greetingForHour(new Date().getHours())}, ${firstName}`
          : greetingForHour(new Date().getHours())
      }
      widgetOptions={WIDGETS.map((widget) => ({
        id: widget.id,
        label: widget.label,
        hint: widget.hint,
        active: activeWidgetIds.includes(widget.id),
        onToggle: () => toggleWidget(widget.id),
      }))}
    >
      {/* Three columns only when there is room for them. Below that the orb
          keeps its fixed 196px while the flanking columns collapse to ~110px,
          which wraps every card headline onto four lines. Stack instead: orb
          first, because it is the subject. */}
      <div className="mt-8 flex flex-col items-center gap-6 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-8">
        <div className="flex w-full flex-col gap-3">
          {activeWidgets
            .filter((widget) => widget.column === "left")
            .map((widget) => widget.render(agent?.name ?? "Conductor"))}
        </div>

        {/* Larger than Spaces' 150px orbit zone: there the orb shares the
            composition, here it is alone and carries the screen. `order-first`
            puts it above the stacked columns on narrow surfaces, since it is
            the subject rather than a flanking element. */}
        <WorkspaceOrbSlot
          className="order-first size-[196px] lg:order-none"
          id="dashboard"
          testId="workspace-hero-orb"
        />

        <div className="flex w-full flex-col gap-3">
          {activeWidgets
            .filter((widget) => widget.column === "right")
            .map((widget) => widget.render(agent?.name ?? "Conductor"))}
        </div>
      </div>
    </WorkspaceDashboardLayout>
  );
}
