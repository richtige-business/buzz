import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/shared/lib/cn";
import { SidebarMenuItem } from "@/shared/ui/sidebar";
import { SidebarMenuLabel } from "@/shared/ui/sidebar-menu-label";

/**
 * `visible: false` renders a fixed-width spacer instead of the arrow, so
 * labels at the same depth stay aligned whether or not their row has a
 * folder behind it (`VaultNavItem.vaultPath === null`, or a `TreeEntry`
 * that is a document / an empty folder).
 */
export type WorkspaceVaultRowArrow =
  | { visible: true; expanded: boolean; onToggle: () => void }
  | { visible: false };

export type WorkspaceVaultRowProps = {
  /** Unique per row — drives the row/arrow testIds and the flattened-tree key. */
  path: string;
  depth: number;
  label: string;
  icon: ReactNode;
  active: boolean;
  arrow: WorkspaceVaultRowArrow;
  onSelect: () => void;
  /**
   * Overrides the label's testId. Promoted destinations (Brain, Agents,
   * Library, ...) already have a stable `WorkspaceNavItem.testId` that a wide
   * band of existing Playwright specs click and assert on directly — this
   * row must not silently swap that id out from under them. Only rows with
   * no prior identity (vault folders/documents loaded lazily under a
   * destination) fall back to the `workspace-vault-label-<path>` pattern.
   */
  labelTestId?: string;
};

const HIT_TARGET_SLOT = "grid size-5 shrink-0 place-items-center";

/**
 * One sidebar row, two independent hit targets.
 *
 * The arrow expands the real vault folder behind this destination; the label
 * navigates to the destination's page. They are separate `<button>`s on
 * purpose — the arrow calls `stopPropagation` so a click on it can never also
 * be read as a click on the label, which is what keeps "expand" and "go"
 * from fighting each other.
 */
export function WorkspaceVaultRow({
  path,
  depth,
  label,
  icon,
  active,
  arrow,
  onSelect,
  labelTestId,
}: WorkspaceVaultRowProps) {
  return (
    <SidebarMenuItem>
      <div
        className={cn(
          "flex w-full min-w-0 items-center gap-1 rounded-md pr-2 text-sm",
          active
            ? "bg-sidebar-active font-semibold text-sidebar-active-foreground"
            : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        )}
        data-testid={`workspace-vault-row-${path}`}
        style={{ paddingLeft: `${4 + depth * 12}px` }}
      >
        {arrow.visible ? (
          <button
            aria-expanded={arrow.expanded}
            aria-label={`${arrow.expanded ? "Collapse" : "Expand"} ${label}`}
            className={cn(
              HIT_TARGET_SLOT,
              "rounded text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground",
            )}
            data-testid={`workspace-vault-arrow-${path}`}
            onClick={(event) => {
              // Two sibling buttons, not nested — this stop is what keeps a
              // future ancestor click handler (or an accidental one) from
              // ever reading an arrow click as a label click too.
              event.stopPropagation();
              arrow.onToggle();
            }}
            type="button"
          >
            <ChevronRight
              className={cn(
                "size-3.5 transition-transform",
                arrow.expanded && "rotate-90",
              )}
            />
          </button>
        ) : (
          <span aria-hidden className={HIT_TARGET_SLOT} />
        )}
        <button
          className="flex h-8 min-w-0 flex-1 items-center gap-2 py-1 text-left"
          data-testid={labelTestId ?? `workspace-vault-label-${path}`}
          onClick={onSelect}
          type="button"
        >
          <span aria-hidden className="grid size-4 shrink-0 place-items-center">
            {icon}
          </span>
          <SidebarMenuLabel>{label}</SidebarMenuLabel>
        </button>
      </div>
    </SidebarMenuItem>
  );
}
