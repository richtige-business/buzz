import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/shared/lib/cn";
import { SidebarMenuButton, SidebarMenuItem } from "@/shared/ui/sidebar";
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
 *
 * The row itself is `SidebarMenuButton` with `asChild`, not a hand-rolled
 * `<div>` with its own padding: that's what puts a depth-0 row on exactly the
 * same left and right edge as Buzz's own `channel-*` rows (they render the
 * same `sidebarMenuButtonVariants` classes inside the same `SidebarGroup`
 * inset). A bespoke wrapper here previously added its own left/right padding
 * on top of the group's, which is the class of drift 03b exists to catch.
 * `asChild` merges those classes onto this row's own `<div>` — a real
 * `<button>` cannot be used for the row itself, since it already contains the
 * nested arrow `<button>`.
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
    <SidebarMenuItem data-testid={`workspace-vault-row-${path}`}>
      <SidebarMenuButton asChild isActive={active}>
        {/* biome-ignore lint/a11y/useSemanticElements: a real <button> would nest the arrow button inside it, which is invalid HTML; Buzz's sibling-action slot (SidebarMenuAction) pins to the right, but the arrow has to sit left inside the indent. */}
        <div
          data-testid={labelTestId ?? `workspace-vault-label-${path}`}
          onClick={onSelect}
          // The row cannot be a real `<button>` — it contains the arrow
          // button, and buttons do not nest — so it carries the role and the
          // keyboard contract by hand: Enter and Space activate it, exactly as
          // a button would, and it takes tab focus like one.
          onKeyDown={(event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            // Space would otherwise scroll the sidebar.
            event.preventDefault();
            onSelect();
          }}
          role="button"
          tabIndex={0}
          // Depth 0 keeps the button's own p-2 untouched — that's the edge
          // that has to match Buzz's rows pixel for pixel. Nested entries add
          // indentation on top of it; the base inset never moves.
          style={depth > 0 ? { paddingLeft: `${8 + depth * 12}px` } : undefined}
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
          <span aria-hidden className="grid size-4 shrink-0 place-items-center">
            {icon}
          </span>
          <SidebarMenuLabel className="flex-1">{label}</SidebarMenuLabel>
        </div>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
