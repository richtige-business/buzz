import { Plus } from "lucide-react";

import { cn } from "@/shared/lib/cn";
import { GalaxyOrb } from "@/features/workspace/ui/GalaxyOrb";
import type { WorkspaceAgent } from "@/features/workspace/model/workspaceAgentRoster";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";

/**
 * The globally centred agent bar.
 *
 * Geometry is transferred from the design reference at Buzz scale: bar 40px tall,
 * 4px/9px padding, 6px gap, 13px radius; agent 30px with a 26px orb inset 2px;
 * add button 28px, first in the row. Scaled up from the reference's 31px bar
 * now that it sits on the surface rather than in the window header.
 *
 * Fixed px on purpose: this bar sits in the top chrome beside the macOS traffic
 * lights, which ignore the app's Cmd +/- rem zoom — matching the deliberate
 * exception already documented in `AppTopChrome`.
 */

type WorkspaceAgentBarProps = {
  activeAgentId: string;
  agents: readonly WorkspaceAgent[];
  onAddAgent: () => void;
  onSelectAgent: (agentId: string) => void;
};

export function WorkspaceAgentBar({
  activeAgentId,
  agents,
  onAddAgent,
  onSelectAgent,
}: WorkspaceAgentBarProps) {
  const [conductor, ...specialists] = agents;

  return (
    <div
      className="flex h-[40px] items-center gap-[6px] rounded-[13px] border border-border/45 bg-background/55 px-[9px] py-[4px] backdrop-blur-sm"
      data-testid="workspace-agent-bar"
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            aria-label="New agent"
            className="grid h-[28px] w-[28px] shrink-0 place-items-center rounded-full border border-dashed border-border text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
            data-testid="workspace-agent-add"
            onClick={onAddAgent}
            type="button"
          >
            <Plus className="size-[13px]" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">New agent</TooltipContent>
      </Tooltip>

      {conductor ? (
        <>
          <AgentOrbButton
            agent={conductor}
            isActive={conductor.id === activeAgentId}
            onSelect={onSelectAgent}
          />
          <span aria-hidden className="h-[21px] w-px shrink-0 bg-border/70" />
        </>
      ) : null}

      {specialists.map((agent) => (
        <AgentOrbButton
          agent={agent}
          isActive={agent.id === activeAgentId}
          key={agent.id}
          onSelect={onSelectAgent}
        />
      ))}
    </div>
  );
}

type AgentOrbButtonProps = {
  agent: WorkspaceAgent;
  isActive: boolean;
  onSelect: (agentId: string) => void;
};

function AgentOrbButton({ agent, isActive, onSelect }: AgentOrbButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          aria-label={agent.name}
          aria-pressed={isActive}
          className={cn(
            "relative h-[30px] w-[30px] shrink-0 rounded-full p-[2px] transition-shadow",
            isActive && "bg-sidebar-accent shadow-[0_0_0_1px_hsl(var(--ring))]",
            !agent.online && "opacity-40",
          )}
          data-agent-id={agent.id}
          data-testid="workspace-agent"
          onClick={() => onSelect(agent.id)}
          type="button"
        >
          <GalaxyOrb color={agent.tone} />
          {agent.online ? (
            <i
              aria-hidden
              className="absolute bottom-0 right-0 size-[7px] rounded-full border border-background bg-emerald-600"
            />
          ) : null}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{agent.name}</TooltipContent>
    </Tooltip>
  );
}
