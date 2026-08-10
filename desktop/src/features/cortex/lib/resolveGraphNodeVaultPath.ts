import type { DocId, FolderId, TreeEntry } from "../ipc/types";

/**
 * The two fields this resolver needs off a `VaultNavItem` — narrowed to
 * avoid importing a `features/workspace` UI type into `features/cortex`
 * (the dependency already runs the other way: `WorkspaceVaultTree` imports
 * `features/cortex/ipc`).
 */
export type VaultPathNavItem = { vaultPath: string | null };

/** The subset of `VaultClient` this resolver calls. */
export type TreeFetcher = {
  tree(folderId: FolderId | null): Promise<TreeEntry[]>;
  docAncestors(docId: DocId): Promise<FolderId[]>;
};

function titleMatch(
  entries: readonly TreeEntry[],
  name: string,
): TreeEntry | undefined {
  return entries.find(
    (entry) =>
      entry.kind !== "document" &&
      entry.title.toLowerCase() === name.toLowerCase(),
  );
}

/**
 * Resolve a document's real ancestor `FolderId` chain (`cortex_doc_ancestors`)
 * into the sidebar tree's own addressing scheme
 * (`"<vaultPath>/<folderId>/.../<docId>"`, see `WorkspaceVaultTree.tsx`'s
 * `flattenVaultTree`), so that `WorkspaceShellContext.revealVaultNode` can
 * expand and select it.
 *
 * The chain (outermost folder first, ending with the document's immediate
 * parent) is exact and id-addressed — it can never drift the way matching
 * `rel_path` segments against `cortex_tree` titles could, because it never
 * looks at a title to walk the chain. The one title lookup that remains is
 * unavoidable rather than best-effort: `VaultNavItem.vaultPath` (a "promoted
 * destination" like `"agents"`) is a name, not a stored folder id — see
 * `workspaceVaultNav.ts` — so recognising that the chain's outermost folder
 * *is* a promoted destination still means resolving that name against the
 * vault root's real children once, the same technique `matchTopLevelFolder`
 * (`WorkspaceVaultTree.tsx`) already uses to render that destination's own
 * row. Unlike the old segment-by-segment walk, this comparison is by real
 * `FolderId`, not by re-matching a title at every level, so a display title
 * drifting anywhere below the root can no longer break the reveal — at
 * worst, a destination name drifting from its own top folder's title just
 * means that folder is treated as living directly under the vault root
 * (Brain) instead of under its destination, which is still a real, correct
 * reveal path, not a failure.
 */
export async function resolveGraphNodeVaultPath(
  client: TreeFetcher,
  navItems: readonly VaultPathNavItem[],
  docId: DocId,
): Promise<string> {
  const ancestors = await client.docAncestors(docId);
  if (ancestors.length === 0) {
    // The document sits directly at the vault root, with no containing
    // folder at all — reachable only through the Brain destination
    // (`vaultPath === ""`), whose row never appends an id for the root
    // itself either.
    return `/${docId}`;
  }

  const [topFolderId, ...rest] = ancestors;
  const rootEntries = await client.tree(null);
  const namedDestination = navItems.find((item) => {
    if (!item.vaultPath) return false;
    return titleMatch(rootEntries, item.vaultPath)?.id === topFolderId;
  });

  let path: string;
  let remaining: readonly FolderId[];
  if (namedDestination?.vaultPath) {
    // A promoted destination (e.g. "agents") owns the outermost folder. Its
    // own sidebar row is keyed by the destination's name, not a folder id —
    // see `flattenVaultTree`'s nav-item branch — so the numeric chain only
    // starts appearing at the next level down.
    path = namedDestination.vaultPath;
    remaining = rest;
  } else {
    // No destination's name matches the outermost folder — this document
    // hangs directly off the vault root, reachable only through the Brain
    // destination (`vaultPath === ""`).
    path = "";
    remaining = ancestors;
  }

  for (const folderId of remaining) {
    path = `${path}/${folderId}`;
  }

  return `${path}/${docId}`;
}
