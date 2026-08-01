import * as React from "react";
import { Info, MoreHorizontal } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";

import { Button } from "@/shared/ui/button";
import { PLUGIN_ENTRIES } from "@/features/workspace/model/workspaceResourceData";
import { BrandIcon } from "@/features/workspace/ui/BrandIcon";
import {
  WorkspaceFindField,
  WorkspacePageShell,
  WorkspaceTabs,
} from "@/features/workspace/ui/resources/WorkspacePageShell";

const TABS = [
  `Enabled ${PLUGIN_ENTRIES.length}`,
  "Needs attention",
  "Disabled",
] as const;

/**
 * Plugins configures what is already connected. Discovery and installation
 * live in Marketplace — the two stay deliberately separate.
 */
export function PluginsScreen() {
  const [tab, setTab] = React.useState<string>(TABS[0]);
  const navigate = useNavigate();
  const entries = tab === TABS[0] ? PLUGIN_ENTRIES : [];

  return (
    <WorkspacePageShell
      actions={
        <>
          <WorkspaceFindField placeholder="Search enabled plugins" />
          <Button
            className="h-8 text-xs"
            onClick={() => void navigate({ to: "/marketplace" })}
            size="sm"
            variant="outline"
          >
            Open Marketplace
          </Button>
        </>
      }
      description="Manage the tools already enabled in your workspace."
      title="Plugins"
    >
      <WorkspaceTabs onValueChange={setTab} tabs={TABS} value={tab} />

      <div className="overflow-hidden rounded-xl border border-border bg-background">
        {entries.map((entry) => (
          <article
            className="grid grid-cols-[38px_1.3fr_1fr_80px_28px] items-center gap-3 border-b border-border/60 px-4 py-3 last:border-b-0"
            data-testid="workspace-plugin-row"
            key={entry.name}
          >
            <span className="grid size-8 place-items-center rounded-lg border border-border bg-background">
              <BrandIcon name={entry.name} />
            </span>
            <span>
              <h3 className="mb-0.5 text-xs font-semibold text-foreground">
                {entry.name}
              </h3>
              <p className="text-2xs text-muted-foreground">
                {entry.description}
              </p>
            </span>
            <span className="flex flex-wrap gap-1">
              {entry.capabilities.map((capability) => (
                <span
                  className="rounded-full bg-accent px-2 py-1 text-2xs text-accent-foreground"
                  key={capability}
                >
                  {capability}
                </span>
              ))}
            </span>
            <span className="text-2xs text-emerald-700 dark:text-emerald-400">
              ● Enabled
            </span>
            <Button className="size-7" size="icon" variant="ghost">
              <MoreHorizontal className="size-3.5" />
            </Button>
          </article>
        ))}

        {entries.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-muted-foreground">
            Nothing in {tab.toLowerCase()}.
          </p>
        ) : null}
      </div>

      <div className="mt-3 flex gap-2 rounded-xl bg-accent px-3.5 py-3 text-2xs text-accent-foreground">
        <Info className="mt-px size-3.5 shrink-0" />
        <span>
          <b className="font-semibold">
            Marketplace and Plugins stay separate.
          </b>{" "}
          Marketplace is for discovering and installing; this page configures
          what is already connected.
        </span>
      </div>
    </WorkspacePageShell>
  );
}
