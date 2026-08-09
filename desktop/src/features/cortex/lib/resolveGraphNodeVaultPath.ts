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
 * Resolve a document's vault-relative path (`GraphNodeRow.relPath`, e.g.
 * `"agents/codex-runtime.md"`, as returned by `cortex_graph_nodes`) into the
 * sidebar tree's own addressing scheme (`"<vaultPath>/<folderId>/.../<docId>"`,
 * see `WorkspaceVaultTree.tsx`'s `flattenVaultTree`), so that
 * `WorkspaceShellContext.revealVaultNode` can expand and select it.
 *
 * Why this walk exists at all, rather than reading an ancestor chain off the
 * backend directly: no `cortex_*` command returns one. `cortex_doc_meta`'s
 * `breadcrumb` is titles only, and its own doc comment on the Rust side is
 * explicit that it is "never a path" — folders above the first brain are
 * deliberately stripped, and titles can legitimately repeat where folder ids
 * cannot. `rel_path` is the one piece of exact, unambiguous data connecting
 * a document to a location, so this resolver walks it down one path segment
 * at a time, turning each folder-name segment into a real `FolderId` by
 * title-matching that level's children — the same best-effort technique
 * `matchTopLevelFolder` (`WorkspaceVaultTree.tsx`) already uses for the top
 * level, extended to every level below it. It is fetch-driven (one
 * `tree()` call per level) rather than reading the sidebar's own node cache,
 * because that cache is private component state and a graph click can name
 * a document whose ancestors the sidebar has never fetched.
 *
 * Best-effort like its precedent: if any folder segment's title has drifted
 * from its on-disk directory name (an anchor doc overriding the display
 * title, for instance), that segment fails to match and this returns `null`
 * rather than guess. The caller still opens the document — it just does not
 * get revealed in the sidebar. The final segment is never title-matched: the
 * document itself is addressed by the real `docId` the caller already has,
 * which is exactly the id-problem answer used everywhere else in this
 * bridge — identity by id, never by parsing a path.
 */
export async function resolveGraphNodeVaultPath(
  client: TreeFetcher,
  navItems: readonly VaultPathNavItem[],
  relPath: string,
  docId: DocId,
): Promise<string | null> {
  const segments = relPath.split("/").filter((segment) => segment.length > 0);
  segments.pop(); // the filename itself — never title-matched, see above

  const rootEntries = await client.tree(null);

  const [topSegment, ...afterTop] = segments;
  const namedDestination = topSegment
    ? navItems.find(
        (item) =>
          item.vaultPath !== null &&
          item.vaultPath !== "" &&
          item.vaultPath.toLowerCase() === topSegment.toLowerCase(),
      )
    : undefined;

  let path: string;
  let folderId: FolderId | null;
  let remaining: readonly string[];

  if (namedDestination?.vaultPath) {
    // A promoted destination (e.g. "agents") owns this document. Its own
    // sidebar row is keyed by the destination's name, not a folder id — see
    // `flattenVaultTree`'s nav-item branch — so the resolved id only starts
    // appearing at the next level down.
    const top = titleMatch(rootEntries, namedDestination.vaultPath);
    if (!top) return null;
    path = namedDestination.vaultPath;
    folderId = top.id;
    remaining = afterTop;
  } else {
    // No destination's name matches the first segment — this document hangs
    // directly off the vault root, reachable only through the Brain
    // destination (`vaultPath === ""`), whose row never appends an id for
    // the root itself either.
    path = "";
    folderId = null;
    remaining = segments;
  }

  for (const segment of remaining) {
    const children = folderId === null ? rootEntries : await client.tree(folderId);
    const match = titleMatch(children, segment);
    if (!match) return null;
    path = `${path}/${match.id}`;
    folderId = match.id;
  }

  return `${path}/${docId}`;
}
