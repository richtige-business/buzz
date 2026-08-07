/**
 * Expansion + selection state for the vault-backed sidebar tree.
 *
 * Two hit targets per row, two independent state slices: the disclosure
 * arrow toggles membership in `expanded`; the label sets `selected`. They
 * never touch each other's slice — see `selectNode` and `toggleNode` below.
 *
 * Paths use `/` as the separator and never have a leading or trailing
 * slash, matching `VaultNavItem.vaultPath` from `workspaceVaultNav.ts`
 * (`null` = no folder/no arrow, `""` = vault root, else a real path).
 */
export type VaultTreeState = {
  expanded: ReadonlySet<string>;
  selected: string | null;
};

/** Every node starts collapsed and nothing is selected. */
export function initialVaultTree(): VaultTreeState {
  return { expanded: new Set(), selected: null };
}

/** Flips one node's expansion. Does not touch `selected`. */
export function toggleNode(
  state: VaultTreeState,
  path: string,
): VaultTreeState {
  const expanded = new Set(state.expanded);
  if (expanded.has(path)) {
    expanded.delete(path);
  } else {
    expanded.add(path);
  }
  return { ...state, expanded };
}

/**
 * Sets `selected` to `path`. Does not expand anything — the label opens the
 * destination, the arrow expands the folder. Conflating the two is what
 * makes a two-target row feel unpredictable.
 */
export function selectNode(
  state: VaultTreeState,
  path: string,
): VaultTreeState {
  return { ...state, selected: path };
}

/**
 * Expands every ancestor of `path` (not `path` itself — a leaf has no
 * children to reveal) and selects `path`.
 */
export function revealNode(
  state: VaultTreeState,
  path: string,
): VaultTreeState {
  const segments = path.split("/");
  const expanded = new Set(state.expanded);
  let prefix = "";
  for (let i = 0; i < segments.length - 1; i++) {
    prefix = prefix === "" ? segments[i] : `${prefix}/${segments[i]}`;
    expanded.add(prefix);
  }
  return { expanded, selected: path };
}
