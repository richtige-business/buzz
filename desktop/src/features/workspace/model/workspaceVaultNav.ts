import {
  WORKSPACE_AGENTS_NAV,
  WORKSPACE_BRAIN_NAV,
  WORKSPACE_DASHBOARD_NAV,
  WORKSPACE_RESOURCE_NAV,
  type WorkspaceNavItem,
} from "./workspaceNavigation";

/**
 * A sidebar destination and the vault folder behind it.
 *
 * `vaultPath: null` means there is no folder, so the row renders without a
 * disclosure arrow. That is the whole contract: the arrow's presence tells the
 * user this destination has files. `""` is the vault root (Brain).
 */
export type VaultNavItem = WorkspaceNavItem & { vaultPath: string | null };

function bind(item: WorkspaceNavItem, vaultPath: string | null): VaultNavItem {
  return { ...item, vaultPath };
}

export const VAULT_NAV: readonly VaultNavItem[] = [
  bind(WORKSPACE_BRAIN_NAV, ""),
  bind(WORKSPACE_DASHBOARD_NAV, null),
  bind(WORKSPACE_AGENTS_NAV, "agents"),
  ...WORKSPACE_RESOURCE_NAV.map((item) => {
    if (item.to === "/library") return bind(item, "library");
    if (item.to === "/projects") return bind(item, "projects");
    // Tasks is Buzz Workflows (kind 30620) — relay-backed, not a vault folder.
    if (item.to === "/workflows") return bind(item, null);
    // Capabilities covers skills and connectors both; the row expands to the
    // two folders rather than splitting into two destinations.
    if (item.to === "/plugins") return bind(item, "capabilities");
    return bind(item, null);
  }),
];

/** Sidebar order for both scopes, minus destinations whose flag is off. */
export function vaultNavItems(
  features: Readonly<Record<string, boolean>>,
): VaultNavItem[] {
  return VAULT_NAV.filter((item) => !item.feature || features[item.feature]);
}
