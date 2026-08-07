import { Check, ChevronsUpDown } from "lucide-react";

import { useCommunities } from "@/features/communities/useCommunities";
import { spaceOptions } from "@/features/workspace/model/spaceOptions";
import { useOptionalWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";

/**
 * Space switcher shown directly beneath the Home/Spaces scope switch.
 *
 * Only meaningful in the Spaces scope: switching a Space calls
 * `switchCommunity`, which is a relay change — it remounts the entire
 * community-scoped subtree via `resetCommunityState()`, not a client-side
 * filter. Home has exactly one implicit context and needs no selector.
 */
export function WorkspaceSpaceSelector() {
  const shell = useOptionalWorkspaceShell();
  const { communities, activeCommunity, switchCommunity } = useCommunities();

  if (shell?.area !== "spaces" || communities.length === 0) {
    return null;
  }

  const options = spaceOptions(communities, activeCommunity?.id ?? null);
  const active = options.find((option) => option.isActive) ?? null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className="mb-2 flex h-8 w-full items-center gap-2 rounded-lg bg-sidebar-foreground/8 px-2 text-left text-xs font-semibold text-sidebar-foreground transition-colors hover:bg-sidebar-foreground/12"
          data-testid="workspace-space-selector"
          type="button"
        >
          <span className="min-w-0 flex-1 truncate">
            {active?.label ?? "Select a Space"}
          </span>
          <ChevronsUpDown className="size-3.5 shrink-0 text-sidebar-foreground/50" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-(--radix-dropdown-menu-trigger-width) min-w-[220px]"
      >
        {options.map((option) => (
          <DropdownMenuItem
            className="flex items-center gap-2"
            data-testid={`workspace-space-option-${option.id}`}
            key={option.id}
            onSelect={() => switchCommunity(option.id)}
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center">
              {option.isActive ? (
                <Check className="h-4 w-4 text-primary" />
              ) : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">{option.label}</span>
              <span className="block truncate text-2xs text-muted-foreground">
                {option.detail}
              </span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
