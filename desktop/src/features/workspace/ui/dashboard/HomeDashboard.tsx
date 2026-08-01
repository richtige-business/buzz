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
import { findWorkspaceAgent } from "@/features/workspace/model/workspaceAgents";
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
  const { activeAgentId, startChat } = useWorkspaceShell();
  const agent = findWorkspaceAgent(activeAgentId);
  const tone = agent?.tone ?? "#9270b7";
  // The greeting addresses the person, not the agent. Reading agent.name here
  // would have produced "Good morning, Fizz" — greeting the workspace on the
  // user's behalf.
  const profileQuery = useProfileQuery();
  // A user with no profile name falls back to their npub, and "Good morning,
  // npub1abc…" is worse than no name at all — so a key is treated as absent.
  const profileName = profileQuery.data?.displayName?.trim() ?? "";
  const firstName = /^npub1/i.test(profileName)
    ? ""
    : (profileName.split(/\s+/)[0] ?? "");

  // The conversation pops over the workspace instead of navigating away, so
  // the dashboard stays visible underneath and the hero orb can fly into the
  // window header.
  const openPersonalChat = (prompt: string) => startChat(prompt);

  return (
    <WorkspaceDashboardLayout
      composer={
        <>
          {/* Suggestions sit above the composer, so the input stays the last
              thing before the edge of the surface. */}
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
          <WorkspaceComposer
            onSubmit={openPersonalChat}
            placeholder="Ask anything, start a task, or brief your agents…"
            tools={HOME_COMPOSER_TOOLS}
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
      widgetOptions={WIDGET_OPTIONS}
    >
      {/* Three columns only when there is room for them. Below that the orb
          keeps its fixed 196px while the flanking columns collapse to ~110px,
          which wraps every card headline onto four lines. Stack instead: orb
          first, because it is the subject. */}
      <div className="mt-8 flex flex-col items-center gap-6 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-8">
        <div className="flex w-full flex-col gap-3">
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

        <WorkspaceOrbSlot
          className="order-first size-[196px] lg:order-none"
          id="dashboard"
          testId="workspace-hero-orb"
        />

        <div className="flex w-full flex-col gap-3">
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
