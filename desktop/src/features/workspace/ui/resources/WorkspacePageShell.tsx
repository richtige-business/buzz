import type * as React from "react";
import { ChevronDown, Search } from "lucide-react";

import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import {
  type ResourceScope,
  useWorkspaceShell,
} from "@/features/workspace/model/WorkspaceShellContext";
import { WorkspaceSurfaceBars } from "@/features/workspace/ui/WorkspaceSurfaceBars";

/**
 * Shared chrome for the resource pages (Library, Automations, Plugins,
 * Marketplace), following the reference composition: title block on the left,
 * the scope lens plus page actions on the right, optional tab row beneath.
 */

const SCOPE_LABELS: Record<ResourceScope, string> = {
  home: "Home only",
  spaces: "Spaces only",
  all: "All workspaces",
};

const SCOPE_ORDER: readonly ResourceScope[] = ["home", "spaces", "all"];

export function WorkspacePageShell({
  actions,
  children,
  description,
  showScopeFilter = true,
  title,
}: {
  actions?: React.ReactNode;
  children: React.ReactNode;
  description: string;
  showScopeFilter?: boolean;
  title: string;
}) {
  return (
    <div
      className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto"
      data-testid={`workspace-page-${title.toLowerCase()}`}
    >
      <WorkspaceSurfaceBars />

      {/* Same light source as Projects and the Dashboard. */}
      <div aria-hidden="true" className="buzz-depth-field" />
      {/* One width constraint, matching Buzz's own Projects and Agents pages
          (max-w-6xl). The reference's 7.5% gutter stood alone there; combining
          it with a max-width capped the content at ~830px and left a third of
          the surface unused, and made the column jump when moving between a
          workspace page and a Buzz one. */}
      <div className="relative z-10 mx-auto w-full max-w-6xl px-8 pb-14 pt-6">
        {/* Stacks below lg, not md. Tailwind breakpoints measure the window,
            but what constrains this header is the content area — the sidebar
            takes ~300px of it. At a 900px window md: is long since active
            while the description only has ~130px, which wrapped one sentence
            onto eight lines. */}
        <div className="mb-7 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            {/* `text-xl font-semibold tracking-tight` is the page title Buzz's
                own screens use; the workspace pages sit in the same shell and
                must not introduce a second title style. */}
            <h2 className="mb-1 text-xl font-semibold tracking-tight text-foreground">
              {title}
            </h2>
            <p className="text-xs text-muted-foreground">{description}</p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {showScopeFilter ? <WorkspaceScopeFilter /> : null}
            {actions}
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

/**
 * The scope lens. Spaces defaults to "Spaces only" and Home to "Home only";
 * the user can widen either to "All workspaces".
 */
export function WorkspaceScopeFilter() {
  const { resourceScope, setResourceScope } = useWorkspaceShell();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          className="h-8 gap-1 text-xs font-normal"
          data-testid="workspace-scope-filter"
          size="sm"
          variant="outline"
        >
          {SCOPE_LABELS[resourceScope]}
          <ChevronDown className="size-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {SCOPE_ORDER.map((scope) => (
          <DropdownMenuItem
            key={scope}
            onSelect={() => setResourceScope(scope)}
          >
            {SCOPE_LABELS[scope]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Reference "find" control — a search affordance in the page actions row. */
export function WorkspaceFindField({
  placeholder,
  className,
}: {
  placeholder: string;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "flex h-8 w-52 items-center gap-2 rounded-lg border border-input bg-background px-2.5 text-xs text-muted-foreground focus-within:ring-1 focus-within:ring-ring",
        className,
      )}
    >
      <Search className="size-3.5 shrink-0" />
      <input
        className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-hidden placeholder:text-muted-foreground"
        placeholder={placeholder}
        type="search"
      />
    </label>
  );
}

/** Reference tab row used by Library, Automations and Plugins. */
export function WorkspaceTabs({
  tabs,
  value,
  onValueChange,
}: {
  tabs: readonly string[];
  value: string;
  onValueChange: (next: string) => void;
}) {
  return (
    <div className="mb-4 flex items-center gap-1 border-b border-border pb-2">
      {tabs.map((tab) => (
        <button
          className={cn(
            "rounded-lg px-2.5 py-1.5 text-xs transition-colors",
            tab === value
              ? "bg-accent font-semibold text-accent-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
          key={tab}
          onClick={() => onValueChange(tab)}
          type="button"
        >
          {tab}
        </button>
      ))}
    </div>
  );
}
