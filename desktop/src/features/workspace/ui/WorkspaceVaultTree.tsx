import { useLocation, useNavigate } from "@tanstack/react-router";
import { Brain, FileText, Folder } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";

import { useFeatureSnapshot } from "@/shared/features";
import { VirtualizedList } from "@/shared/ui/VirtualizedList";
import type { FolderId, TreeEntry } from "@/features/cortex/ipc/types";
import { vaultClient } from "@/features/cortex/ipc/vaultClient";
import {
  type VaultNavItem,
  vaultNavItems,
} from "@/features/workspace/model/workspaceVaultNav";
import {
  initialVaultTree,
  selectNode,
  toggleNode,
  type VaultTreeState,
} from "@/features/workspace/model/vaultTreeState";

import { WorkspaceVaultRow } from "./WorkspaceVaultRow";

/** One vault node's fetch state. Lives only as long as this tree is mounted. */
type NodeLoad =
  | { status: "loading" }
  | { status: "loaded"; entries: readonly TreeEntry[] }
  | { status: "error" };

type NodeCache = ReadonlyMap<string, NodeLoad>;

/**
 * Matches a top-level `VaultNavItem.vaultPath` (e.g. "agents") against the
 * vault root's own children to find the real `TreeEntry` behind it.
 *
 * `cortex_tree` only accepts a numeric `FolderId`, and `TreeEntry` never
 * exposes a slug or filesystem path — title is the only string the IPC
 * surface gives us, so this is a best-effort, case-insensitive match.
 * Exported and unit-tested on its own: it is the one place this component
 * bridges a design-time path string to a runtime vault id, and a title that
 * drifts from its folder name (an anchor doc overriding the display title,
 * for instance) must degrade to "no children" rather than throw somewhere
 * that takes the row down with it.
 */
export function matchTopLevelFolder(
  entries: readonly TreeEntry[],
  vaultPath: string,
): TreeEntry | undefined {
  return entries.find(
    (entry) =>
      entry.kind !== "document" &&
      entry.title.toLowerCase() === vaultPath.toLowerCase(),
  );
}

function entryIcon(kind: TreeEntry["kind"]) {
  if (kind === "document") {
    return <FileText className="size-3.5 text-sidebar-foreground/60" />;
  }
  if (kind === "brain" || kind === "sub_brain") {
    return <Brain className="size-3.5 text-sidebar-foreground/60" />;
  }
  return <Folder className="size-3.5 text-sidebar-foreground/60" />;
}

/**
 * One flattened, renderable row of the vault-backed sidebar tree.
 *
 * Exactly one of `navItem` / `entry` is set — `navItem` for the fixed
 * depth-0 destinations, `entry` for a vault node loaded under one of them.
 * Deliberately JSX-free and free of any callback closures so it stays a pure,
 * unit-testable data shape, mirroring `TreeRow` in the old Explorer's
 * `treeStore.ts`.
 */
export type VaultTreeRow = {
  key: string;
  path: string;
  depth: number;
  label: string;
  active: boolean;
  labelTestId?: string;
  hasArrow: boolean;
  expanded: boolean;
  navItem: VaultNavItem | null;
  entry: TreeEntry | null;
};

/**
 * Flattens the nav destinations plus every expanded, loaded subtree beneath
 * them into a single ordered row list.
 *
 * This is the same trick `treeStore.ts::visibleRows` used for the old
 * Explorer: a collapsed folder — or one whose children have not loaded yet —
 * costs nothing here, so the row count stays proportional to what is actually
 * open, not to vault size. That bounded list is what a virtualized window can
 * then render a slice of instead of the whole recursive tree.
 */
export function flattenVaultTree(
  items: readonly VaultNavItem[],
  tree: VaultTreeState,
  cache: NodeCache,
  activePathname: string,
): VaultTreeRow[] {
  const rows: VaultTreeRow[] = [];

  const walkEntries = (
    entries: readonly TreeEntry[],
    parentPath: string,
    depth: number,
  ) => {
    for (const entry of entries) {
      const path = `${parentPath}/${entry.id}`;
      const isFolder = entry.kind !== "document";
      const hasArrow = isFolder && entry.childCount > 0;
      const expanded = tree.expanded.has(path);
      rows.push({
        key: path,
        path,
        depth,
        label: entry.title,
        active: tree.selected === path,
        hasArrow,
        expanded,
        navItem: null,
        entry,
      });
      if (hasArrow && expanded) {
        const childState = cache.get(path);
        if (childState?.status === "loaded") {
          walkEntries(childState.entries, path, depth + 1);
        }
      }
    }
  };

  for (const item of items) {
    const isVaultNode = item.vaultPath !== null;
    const path = item.vaultPath ?? item.testId;
    const expanded =
      isVaultNode && tree.expanded.has(item.vaultPath as string);
    rows.push({
      key: item.to,
      path,
      depth: 0,
      label: item.label,
      active: activePathname === item.to,
      labelTestId: item.testId,
      hasArrow: isVaultNode,
      expanded,
      navItem: item,
      entry: null,
    });
    if (isVaultNode && expanded) {
      const childState = cache.get(item.vaultPath as string);
      if (childState?.status === "loaded") {
        walkEntries(childState.entries, item.vaultPath as string, 1);
      }
    }
  }

  return rows;
}

/**
 * The vault-backed sidebar tree: one row per `VaultNavItem`, each optionally
 * expandable into the real Cortex folder behind it.
 *
 * Ownership split deliberately mirrors the two hit targets on
 * `WorkspaceVaultRow`: expansion state (`VaultTreeState`) and the lazy fetch
 * cache are both local to this component, not lifted into a shared store —
 * nothing outside the sidebar needs to know which folders are open.
 *
 * Rendering is windowed the same way the old Explorer windowed its column
 * (`Explorer.tsx` + `treeStore.ts::visibleRows`): the full nav-plus-expanded
 * tree is flattened once into `rows`, and `VirtualizedList` mounts only the
 * rows currently in view. A recursive `entries.map` component tree — what
 * this file used to be — cannot do that: React has to mount every descendant
 * of an expanded node before it can decide which of them are actually
 * visible. Flattening first is what makes a 600-document brain cost DOM
 * nodes proportional to the viewport, not to the brain.
 */
export function WorkspaceVaultTree() {
  const location = useLocation();
  const navigate = useNavigate();
  const features = useFeatureSnapshot();
  const items = useMemo(() => vaultNavItems(features), [features]);

  const [tree, setTreeState] = useState<VaultTreeState>(initialVaultTree);
  const setTree = useCallback(
    (updater: (state: VaultTreeState) => VaultTreeState) =>
      setTreeState((state) => updater(state)),
    [],
  );

  const [cache, setCache] = useState<NodeCache>(new Map());
  // Keyed the same as `cache` — lets concurrent callers for the same node
  // (e.g. two nav rows resolving against the shared vault root at once)
  // share one in-flight request instead of firing duplicate IPC calls.
  const inFlight = useRef(new Map<string, Promise<readonly TreeEntry[]>>());

  const fetchAndCache = useCallback(
    (
      path: string,
      folderId: FolderId | null,
    ): Promise<readonly TreeEntry[]> => {
      const existing = inFlight.current.get(path);
      if (existing) return existing;

      setCache((current) => new Map(current).set(path, { status: "loading" }));
      const request = vaultClient
        .tree(folderId)
        .then((entries) => {
          setCache((current) =>
            new Map(current).set(path, { status: "loaded", entries }),
          );
          return entries;
        })
        .catch((error: unknown) => {
          // The vault may not be open, or the fetch may fail outright — the
          // row must keep working either way, so this only marks the node
          // errored rather than surfacing anywhere that could take the rest
          // of the sidebar down with it.
          setCache((current) =>
            new Map(current).set(path, { status: "error" }),
          );
          throw error;
        })
        .finally(() => {
          inFlight.current.delete(path);
        });
      inFlight.current.set(path, request);
      return request;
    },
    [],
  );

  const ensureLoaded = useCallback(
    (path: string, folderId: FolderId | null) => {
      if (cache.has(path)) return;
      void fetchAndCache(path, folderId).catch(() => {});
    },
    [cache, fetchAndCache],
  );

  /**
   * A promoted destination's `vaultPath` (e.g. "agents") names a top-level
   * vault folder, but `cortex_tree` only accepts a numeric `FolderId` — there
   * is no path-based lookup in the Cortex IPC surface. The only way to turn
   * that name into an id is to fetch the vault root's own children and match
   * on title. Every deeper level then uses the real `FolderId` a `TreeEntry`
   * already carries, so this match only ever runs once per top-level item.
   */
  const resolveTopLevelFolderId = useCallback(
    async (vaultPath: string): Promise<FolderId | null> => {
      if (vaultPath === "") return null;
      const rootState = cache.get("");
      const rootEntries =
        rootState?.status === "loaded"
          ? rootState.entries
          : await fetchAndCache("", null);
      const match = matchTopLevelFolder(rootEntries, vaultPath);
      if (!match) {
        throw new Error(`No vault folder matches "${vaultPath}"`);
      }
      return match.id;
    },
    [cache, fetchAndCache],
  );

  const ensureTopLevelLoaded = useCallback(
    (vaultPath: string) => {
      if (vaultPath === "") {
        ensureLoaded("", null);
        return;
      }
      if (cache.has(vaultPath)) return;
      void resolveTopLevelFolderId(vaultPath)
        .then((folderId) => fetchAndCache(vaultPath, folderId))
        .catch(() => {
          setCache((current) =>
            new Map(current).set(vaultPath, { status: "error" }),
          );
        });
    },
    [cache, ensureLoaded, fetchAndCache, resolveTopLevelFolderId],
  );

  const rows = useMemo(
    () => flattenVaultTree(items, tree, cache, location.pathname),
    [items, tree, cache, location.pathname],
  );

  // Both handlers take the row rather than closing over one — stable
  // identities across renders, which matters here: VirtualizedList
  // re-renders internally on every scroll tick, and a fresh closure per row
  // on every WorkspaceVaultTree render would do needless work each time the
  // nav/tree/cache actually changes (AGENTS.md § Common Gotchas #7).
  const handleToggle = useCallback(
    (row: VaultTreeRow) => {
      if (row.navItem) {
        const vaultPath = row.navItem.vaultPath as string;
        setTree((state) => toggleNode(state, vaultPath));
        ensureTopLevelLoaded(vaultPath);
      } else if (row.entry) {
        setTree((state) => toggleNode(state, row.path));
        ensureLoaded(row.path, row.entry.id);
      }
    },
    [ensureLoaded, ensureTopLevelLoaded, setTree],
  );

  const handleSelect = useCallback(
    (row: VaultTreeRow) => {
      if (row.navItem) {
        void navigate({ to: row.navItem.to });
      } else {
        setTree((state) => selectNode(state, row.path));
      }
    },
    [navigate, setTree],
  );

  const renderRow = useCallback(
    (row: VaultTreeRow) => (
      <WorkspaceVaultRow
        active={row.active}
        arrow={
          row.hasArrow
            ? {
                expanded: row.expanded,
                onToggle: () => handleToggle(row),
                visible: true,
              }
            : { visible: false }
        }
        depth={row.depth}
        icon={
          row.navItem ? (
            <row.navItem.icon className="size-4" />
          ) : row.entry ? (
            entryIcon(row.entry.kind)
          ) : null
        }
        label={row.label}
        labelTestId={row.labelTestId}
        onSelect={() => handleSelect(row)}
        path={row.path}
      />
    ),
    [handleSelect, handleToggle],
  );

  return (
    <VirtualizedList
      className="max-h-96"
      estimateSize={32}
      getItemKey={(row) => row.key}
      items={rows}
      renderItem={renderRow}
    />
  );
}
