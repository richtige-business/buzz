import { Plus } from "lucide-react";

import { cn } from "@/shared/lib/cn";
import { GalaxyOrb } from "@/features/workspace/ui/GalaxyOrb";
import {
  WORKSPACE_AGENTS,
  type WorkspaceAgent,
} from "@/features/workspace/model/workspaceAgents";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";

/**
 * The globally centred agent bar.
 *
 * Geometry is transferred from the design reference at Buzz scale: bar 32px
 * tall (reference 31px in a 39px chrome → 32px in Buzz's 40px chrome), 3px/7px
 * padding, 5px gap, 11px radius; agent 24px with a 20px orb inset 2px; add
 * button 22px, first in the row.
 *
 * Fixed px on purpose: this bar sits in the top chrome beside the macOS traffic
 * lights, which ignore the app's Cmd +/- rem zoom — matching the deliberate
 * exception already documented in `AppTopChrome`.
 */

type WorkspaceAgentBarProps = {
  activeAgentId: string;
  agents?: readonly WorkspaceAgent[];
  onAddAgent: () => void;
  onSelectAgent: (agentId: string) => void;
};

export function WorkspaceAgentBar({
  activeAgentId,
  agents = WORKSPACE_AGENTS,
  onAddAgent,
  onSelectAgent,
}: WorkspaceAgentBarProps) {
  const [conductor, ...specialists] = agents;

  return (
    <div
      className="flex h-[32px] items-center gap-[5px] rounded-[11px] border border-border/45 bg-background/55 px-[7px] py-[3px] backdrop-blur-sm"
      data-testid="workspace-agent-bar"
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            aria-label="New agent"
            className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full border border-dashed border-border text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
            data-testid="workspace-agent-add"
            onClick={onAddAgent}
            type="button"
          >
            <Plus className="size-[11px]" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">New agent</TooltipContent>
      </Tooltip>

      {conductor ? (
        <AgentOrbButton
          agent={conductor}
          isActive={conductor.id === activeAgentId}
          onSelect={onSelectAgent}
        />
      ) : null}

      <span aria-hidden className="h-[17px] w-px shrink-0 bg-border/70" />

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
            "relative h-[24px] w-[24px] shrink-0 rounded-full p-[2px] transition-shadow",
            isActive && "bg-sidebar-accent shadow-[0_0_0_1px_hsl(var(--ring))]",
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
              className="absolute bottom-0 right-0 size-[6px] rounded-full border border-background bg-emerald-600"
            />
          ) : null}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{agent.name}</TooltipContent>
    </Tooltip>
  );
}
