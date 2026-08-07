import { useLocation, useNavigate } from "@tanstack/react-router";
import { Brain, FileText, Folder } from "lucide-react";
import { Fragment, useCallback, useMemo, useRef, useState } from "react";

import { useFeatureSnapshot } from "@/shared/features";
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
 * Renders the already-loaded children of one expanded node.
 *
 * Nested paths are synthesized as `${parentPath}/${entry.id}` — `TreeEntry`
 * never exposes a slug or a filesystem path (see `cortex/ipc/types.ts`), so
 * the numeric vault id is the only stable segment available past the first
 * hop. It is only ever used as an opaque key for tree/test-id state here,
 * never re-parsed back into a path.
 */
function VaultChildRows({
  cache,
  depth,
  ensureLoaded,
  entries,
  parentPath,
  setTree,
  tree,
}: {
  cache: NodeCache;
  depth: number;
  ensureLoaded: (path: string, folderId: FolderId) => void;
  entries: readonly TreeEntry[];
  parentPath: string;
  setTree: (updater: (state: VaultTreeState) => VaultTreeState) => void;
  tree: VaultTreeState;
}) {
  return (
    <>
      {entries.map((entry) => {
        const path = `${parentPath}/${entry.id}`;
        const isFolder = entry.kind !== "document";
        const hasArrow = isFolder && entry.childCount > 0;
        const expanded = tree.expanded.has(path);
        const childState = cache.get(path);

        return (
          <Fragment key={path}>
            <WorkspaceVaultRow
              active={tree.selected === path}
              arrow={
                hasArrow
                  ? {
                      expanded,
                      onToggle: () => {
                        setTree((state) => toggleNode(state, path));
                        ensureLoaded(path, entry.id);
                      },
                      visible: true,
                    }
                  : { visible: false }
              }
              depth={depth}
              icon={entryIcon(entry.kind)}
              label={entry.title}
              onSelect={() => setTree((state) => selectNode(state, path))}
              path={path}
            />
            {hasArrow && expanded && childState?.status === "loaded" ? (
              <VaultChildRows
                cache={cache}
                depth={depth + 1}
                ensureLoaded={ensureLoaded}
                entries={childState.entries}
                parentPath={path}
                setTree={setTree}
                tree={tree}
              />
            ) : null}
          </Fragment>
        );
      })}
    </>
  );
}

/**
 * The vault-backed sidebar tree: one row per `VaultNavItem`, each optionally
 * expandable into the real Cortex folder behind it.
 *
 * Ownership split deliberately mirrors the two hit targets on
 * `WorkspaceVaultRow`: expansion state (`VaultTreeState`) and the lazy fetch
 * cache are both local to this component, not lifted into a shared store —
 * nothing outside the sidebar needs to know which folders are open.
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

  const rowFor = (item: VaultNavItem) => {
    const isVaultNode = item.vaultPath !== null;
    const path = item.vaultPath ?? item.testId;
    const expanded = isVaultNode && tree.expanded.has(item.vaultPath as string);
    const childState = isVaultNode
      ? cache.get(item.vaultPath as string)
      : undefined;

    return (
      <Fragment key={item.to}>
        <WorkspaceVaultRow
          active={location.pathname === item.to}
          arrow={
            isVaultNode
              ? {
                  expanded,
                  onToggle: () => {
                    const vaultPath = item.vaultPath as string;
                    setTree((state) => toggleNode(state, vaultPath));
                    ensureTopLevelLoaded(vaultPath);
                  },
                  visible: true,
                }
              : { visible: false }
          }
          depth={0}
          icon={<item.icon className="size-4" />}
          label={item.label}
          labelTestId={item.testId}
          onSelect={() => void navigate({ to: item.to })}
          path={path}
        />
        {isVaultNode && expanded && childState?.status === "loaded" ? (
          <VaultChildRows
            cache={cache}
            depth={1}
            ensureLoaded={ensureLoaded}
            entries={childState.entries}
            parentPath={item.vaultPath as string}
            setTree={setTree}
            tree={tree}
          />
        ) : null}
      </Fragment>
    );
  };

  return <>{items.map(rowFor)}</>;
}
