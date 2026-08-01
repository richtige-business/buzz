import { AlertTriangle, Bot, Hash, Layers, Users, Zap } from "lucide-react";

import { cn } from "@/shared/lib/cn";
import { GalaxyOrb } from "@/features/workspace/ui/GalaxyOrb";
import { CONDUCTOR_TONE } from "@/features/workspace/model/agentTone";
import { useWorkspaceAgents } from "@/features/workspace/model/useWorkspaceAgents";
import { useWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import { WorkspaceComposer } from "@/features/workspace/ui/dashboard/WorkspaceComposer";
import {
  WorkspaceDashboardLayout,
  WorkspaceInsightCard,
} from "@/features/workspace/ui/dashboard/WorkspaceDashboardLayout";
import { WorkspaceOrbSlot } from "@/features/workspace/ui/dashboard/WorkspaceHeroOrbLayer";

const WIDGET_OPTIONS = [
  { label: "Space analytics", hint: "Activity across spaces" },
  { label: "Council activity", hint: "Runs and decisions" },
  { label: "Automations", hint: "Scheduled and active" },
  { label: "Channel pulse", hint: "Unread and trending" },
] as const;

const COMPOSER_TOOLS = [
  { label: "Context", icon: Layers },
  { label: "Choose spaces", icon: Hash },
  { label: "Agent team", icon: Bot },
] as const;

/**
 * The orbit: the conductor largest and in front, specialists staggered behind
 * it to either side, exactly as in the reference.
 *
 * Four slots for up to four specialists, but the Welcome Team has two
 * (Research, Builder). Slots are chosen by count via `orbitSlots`, not filled
 * in array order — two specialists take the pair nearest the conductor
 * (indices 1 and 2), so they sit symmetrically rather than both landing left.
 */
const ORBIT = [
  { size: 48, offset: "-translate-x-[132px]", opacity: "opacity-80", z: "z-0" },
  { size: 56, offset: "-translate-x-[76px]", opacity: "opacity-90", z: "z-10" },
  { size: 56, offset: "translate-x-[76px]", opacity: "opacity-90", z: "z-10" },
  { size: 48, offset: "translate-x-[132px]", opacity: "opacity-80", z: "z-0" },
] as const;

/** The `count` slots nearest the conductor, for exactly that many specialists. */
function orbitSlots(count: number): readonly (typeof ORBIT)[number][] {
  const start = Math.floor((ORBIT.length - count) / 2);
  return ORBIT.slice(start, start + count);
}

/**
 * Spaces — the multi-agent command centre.
 *
 * Same visual language as Home, but the orb stage shows the conductor plus the
 * active specialists, and the widgets explain what is happening across spaces.
 * No Chat/Canvas switch here either.
 */
export function SpacesDashboard() {
  const { activeAgentId, pendingChat, sendChatPrompt } = useWorkspaceShell();
  const { agents, conductor } = useWorkspaceAgents();

  const tone = conductor?.tone ?? CONDUCTOR_TONE;
  const specialists = agents.filter((agent) => !agent.conductor);
  const isLensed = conductor != null && activeAgentId !== conductor.id;
  const lensedAgent = agents.find((agent) => agent.id === activeAgentId);

  return (
    <WorkspaceDashboardLayout
      composer={
        <WorkspaceComposer
          onSubmit={sendChatPrompt}
          placeholder={
            pendingChat
              ? `Message ${conductor?.name ?? "your agents"} …`
              : "Ask across your spaces, start a council, or brief your active agents…"
          }
          tools={COMPOSER_TOOLS}
        />
      }
      kicker="Spaces dashboard"
      orbTone={tone}
      subtitle={
        isLensed && lensedAgent
          ? `Filtered to ${lensedAgent.name}. Select the conductor to see every agent.`
          : "Agents, councils and conversations working across your spaces."
      }
      title="Your active intelligence network"
      widgetOptions={WIDGET_OPTIONS}
    >
      <div className="mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-6">
        <div className="flex flex-col gap-3">
          <WorkspaceInsightCard
            body="Five agents agree on the Home → Spaces model. One naming conflict remains unresolved."
            eyebrow="Council insight"
            footer={
              <>
                <span>3 agents contributed</span>
                <b className="ml-auto font-semibold text-foreground">
                  Open council →
                </b>
              </>
            }
            headline="Product Strategy needs your decision"
            icon={Users}
          />
          <WorkspaceInsightCard
            body="Three external agent actions and four outbound drafts are paused for your review."
            eyebrow="Needs attention"
            footer={
              <>
                <span>Oldest waiting 42 min</span>
                <b className="ml-auto font-semibold text-foreground">
                  Review 7 →
                </b>
              </>
            }
            headline="Seven actions await approval"
            icon={AlertTriangle}
            tone="amber"
          />
        </div>

        <div
          className="relative flex h-[150px] w-[320px] items-center justify-center"
          data-testid="workspace-orbit"
        >
          {specialists.map((agent, index) => {
            const slot = orbitSlots(specialists.length)[index];
            if (!slot) {
              return null;
            }
            return (
              <div
                className={cn(
                  "absolute rounded-full transition-opacity",
                  slot.offset,
                  slot.z,
                  isLensed && agent.id !== activeAgentId
                    ? "opacity-25"
                    : slot.opacity,
                )}
                key={agent.id}
                style={{ height: slot.size, width: slot.size }}
              >
                <GalaxyOrb color={agent.tone} />
              </div>
            );
          })}

          <WorkspaceOrbSlot
            className="relative z-20 size-[104px]"
            id="dashboard"
          />

          <span className="absolute -bottom-1 text-2xs text-muted-foreground">
            Conductor + {specialists.length} active agents
          </span>
        </div>

        <div className="flex flex-col gap-3">
          <WorkspaceInsightCard
            body="Twenty-four new messages produced three accepted UI decisions and one open review."
            eyebrow="Channel pulse"
            footer={
              <>
                <span>8 people · 4 agents active</span>
                <b className="ml-auto font-semibold text-foreground">
                  View channel →
                </b>
              </>
            }
            headline="#design is converging quickly"
            icon={Hash}
            tone="sky"
          />
          <WorkspaceInsightCard
            body="The next run prepares tomorrow morning's cross-space briefing in 18 minutes."
            eyebrow="Automation health"
            footer={
              <>
                <span>98.4% success this week</span>
                <b className="ml-auto font-semibold text-foreground">
                  View runs →
                </b>
              </>
            }
            headline="All twelve workflows are healthy"
            icon={Zap}
            tone="emerald"
          />
        </div>
      </div>
    </WorkspaceDashboardLayout>
  );
}
