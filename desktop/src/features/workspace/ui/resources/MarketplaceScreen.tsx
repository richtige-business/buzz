import { Sparkles } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";

import { Button } from "@/shared/ui/button";
import { MARKETPLACE_ENTRIES } from "@/features/workspace/model/workspaceResourceData";
import { BrandIcon, hasBrandIcon } from "@/features/workspace/ui/BrandIcon";
import {
  WorkspaceFindField,
  WorkspacePageShell,
} from "@/features/workspace/ui/resources/WorkspacePageShell";

/**
 * Marketplace discovers and installs capabilities. Configuration of what is
 * already connected belongs to Plugins.
 */
export function MarketplaceScreen() {
  const navigate = useNavigate();

  return (
    <WorkspacePageShell
      actions={
        <Button
          className="h-8 text-xs"
          onClick={() => void navigate({ to: "/plugins" })}
          size="sm"
          variant="outline"
        >
          View installed
        </Button>
      }
      description="Discover trusted agents, capabilities and integrations."
      showScopeFilter={false}
      title="Marketplace"
    >
      <div className="relative mb-5 overflow-hidden rounded-2xl border border-border bg-accent/60 p-6">
        <h3 className="mb-2 text-lg font-medium text-foreground">
          Extend what your workspace can do.
        </h3>
        <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
          Browse verified agents and integrations. Installations remain inactive
          until permissions and credentials are reviewed.
        </p>
        <WorkspaceFindField
          className="mt-4 w-80"
          placeholder="Search agents and integrations"
        />
      </div>

      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">
          Featured for you
        </h3>
        <Button className="h-7 text-2xs" size="sm" variant="ghost">
          View all →
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {MARKETPLACE_ENTRIES.map((entry) => (
          <article
            className="relative rounded-xl border border-border bg-background p-3.5 pb-14"
            data-testid="workspace-marketplace-card"
            key={entry.name}
          >
            <div className="flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-lg border border-border bg-background">
                {hasBrandIcon(entry.name) ? (
                  <BrandIcon name={entry.name} />
                ) : (
                  <Sparkles className="size-4 text-muted-foreground" />
                )}
              </span>
              <h3 className="text-xs font-semibold text-foreground">
                {entry.name}
              </h3>
            </div>
            <p className="mt-2.5 text-2xs leading-relaxed text-muted-foreground">
              {entry.description}
            </p>
            <Button
              className="absolute bottom-3 right-3 h-7 text-2xs"
              size="sm"
              variant="outline"
            >
              Install
            </Button>
          </article>
        ))}
      </div>
    </WorkspacePageShell>
  );
}
