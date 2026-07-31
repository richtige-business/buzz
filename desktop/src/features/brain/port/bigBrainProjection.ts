import type { CortexModule, CortexModuleId } from "../lib/cortexModule.ts";

/** Synthetic root used by the original Big Brain graph. */
export const BIG_BRAIN_ROOT_NODE_ID = "brain:root";

export type BigBrainFrontmatter = Readonly<Record<string, unknown>>;

export type BigBrainWikiLink = {
  target: string;
  alias: string | null;
};

/** Source document projected into the original Big Brain file model. */
export type BigBrainFile = {
  id: string;
  name: string;
  path: string;
  content: string;
  body: string;
  frontmatter: BigBrainFrontmatter;
  wikiLinks: readonly BigBrainWikiLink[];
  moduleId: CortexModuleId;
  moduleTitle: string;
  vaultId: CortexModuleId;
  folderId: string | null;
  source: CortexModule["source"];
  visibility: CortexModule["visibility"];
};

/** One stable folder in a projected Big Brain vault tree. */
export type BigBrainFolder = {
  id: string;
  name: string;
  path: string;
  vaultId: CortexModuleId;
  parentId: string | null;
  fileIds: readonly string[];
  folderIds: readonly string[];
  moduleIds: readonly CortexModuleId[];
  isSubBrain: boolean;
  anchorFileId: string | null;
};

export type BigBrainGraphNode = {
  id: string;
  title: string;
  /** Verbatim root-module title, retained separately from the graph label. */
  sourceTitle?: string;
  path: string;
  weight: number;
  vaultId: CortexModuleId | null;
  moduleId: CortexModuleId | null;
  unresolved?: boolean;
  brain?: boolean;
  subBrain?: boolean;
};

export type BigBrainGraphEdge = {
  id: string;
  source: string;
  target: string;
  kind: "wiki" | "brain-map";
  unresolved?: boolean;
  brainAnchor?: boolean;
};

export type BigBrainScope =
  | {
      id: string;
      type: "vault";
      vaultId: CortexModuleId;
      moduleId: CortexModuleId;
      folderPath: null;
      nodeIds: readonly string[];
    }
  | {
      id: string;
      type: "module";
      vaultId: CortexModuleId;
      moduleId: CortexModuleId;
      folderPath: null;
      nodeIds: readonly string[];
    }
  | {
      id: string;
      type: "folder";
      vaultId: CortexModuleId;
      moduleId: CortexModuleId | null;
      folderPath: string;
      nodeIds: readonly string[];
    }
  | {
      id: string;
      type: "file";
      vaultId: CortexModuleId;
      moduleId: CortexModuleId;
      folderPath: string | null;
      nodeIds: readonly string[];
    };

/** Immutable data model consumed by the source-faithful Big Brain port. */
export type BigBrainCorpus = {
  files: readonly BigBrainFile[];
  folders: readonly BigBrainFolder[];
  rootFolderIds: readonly string[];
  nodes: readonly BigBrainGraphNode[];
  edges: readonly BigBrainGraphEdge[];
  scopes: readonly BigBrainScope[];
};

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;
const WIKI_LINK = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g;
const NON_BRAIN_SUBTREES = new Set([
  "raw",
  "code",
  "demo-wikis",
  "docs",
  "node_modules",
  ".git",
  ".next",
  ".obsidian",
  "venv",
  "__pycache__",
  "dist",
  "build",
  ".worktrees",
  "archive",
]);
const BRAIN_META_FILES = new Set([
  "index.md",
  "log.md",
  "agent_start.md",
  ".brain-folder.md",
]);
const ROOT_BRAIN_META_FILES = new Set([
  ...BRAIN_META_FILES,
  "brain_protocol.md",
]);

function normalisePath(path: string): string {
  return path.replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
}

function fileName(path: string): string {
  return normalisePath(path).split("/").at(-1) ?? path;
}

function folderPath(path: string): string {
  const parts = normalisePath(path).split("/").filter(Boolean);
  parts.pop();
  return parts.join("/");
}

function folderName(path: string): string {
  return normalisePath(path).split("/").at(-1) ?? path;
}

function fileId(vaultId: CortexModuleId, path: string): string {
  return `file:${vaultId}:${normalisePath(path)}`;
}

function folderId(vaultId: CortexModuleId, path: string): string {
  return `folder:${vaultId}:${normalisePath(path)}`;
}

function vaultNodeId(vaultId: CortexModuleId): string {
  return `brain:vault:${vaultId}`;
}

function subBrainNodeId(vaultId: CortexModuleId, path: string): string {
  return `subbrain:${vaultId}:${normalisePath(path)}`;
}

function subBrainNodePath(vaultId: CortexModuleId, path: string): string {
  return `brain://${vaultId}/${normalisePath(path)}`;
}

function cleanTarget(target: string): string {
  return target.trim().replace(/\.md$/i, "").replace(/^\/+/, "");
}

function parseDocument(content: string): {
  frontmatter: BigBrainFrontmatter;
  body: string;
} {
  const match = FRONTMATTER.exec(content);
  if (!match) return { frontmatter: {}, body: content };
  try {
    const lines = (match[1] ?? "").split(/\r?\n/);
    const frontmatter: Record<string, unknown> = {};
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index] ?? "";
      const scalar = /^([^:#][^:]*):(.*)$/.exec(line);
      if (!scalar) continue;
      const key = scalar[1]?.trim();
      if (!key) continue;
      const raw = scalar[2]?.trim() ?? "";
      const list: string[] = [];
      while (/^\s+-\s+/.test(lines[index + 1] ?? "")) {
        index += 1;
        list.push((lines[index] ?? "").replace(/^\s+-\s+/, "").trim());
      }
      if (list.length > 0) {
        frontmatter[key] = list;
      } else if (raw.startsWith("[") && raw.endsWith("]")) {
        frontmatter[key] = raw
          .slice(1, -1)
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
      } else if (raw === "true" || raw === "false") {
        frontmatter[key] = raw === "true";
      } else if (raw === "null") {
        frontmatter[key] = null;
      } else if (/^-?\d+(?:\.\d+)?$/.test(raw)) {
        frontmatter[key] = Number(raw);
      } else {
        frontmatter[key] = raw.replace(/^(['"])(.*)\1$/, "$2");
      }
    }
    return { frontmatter, body: match[2] ?? "" };
  } catch {
    return { frontmatter: {}, body: content };
  }
}

function extractWikiLinks(content: string): BigBrainWikiLink[] {
  const links: BigBrainWikiLink[] = [];
  for (const match of content.matchAll(WIKI_LINK)) {
    const target = cleanTarget(match[1] ?? "");
    if (!target) continue;
    const alias = match[2]?.trim() || null;
    links.push({ target, alias });
  }
  return links;
}

function isInNonBrainSubtree(path: string): boolean {
  return normalisePath(path)
    .split("/")
    .some((part) => NON_BRAIN_SUBTREES.has(part.toLowerCase()));
}

function isMatchingAnchor(
  file: BigBrainFile,
  folder: Pick<BigBrainFolder, "name">,
): boolean {
  const expectedBase = folder.name.toLowerCase();
  const expected = expectedBase.endsWith("-brain")
    ? `${expectedBase}.md`
    : `${expectedBase}-brain.md`;
  return file.name.toLowerCase() === expected;
}

function prettySubBrainTitle(path: string): string {
  const segment = folderName(path);
  const base = segment
    .replace(/-brain$/i, "")
    .replace(/[-_]+/g, " ")
    .trim();
  const title = base.charAt(0).toUpperCase() + base.slice(1);
  return /(^|\/)cortex(\/|$)/i.test(path) ? title : `${title} Brain`;
}

function ancestors(path: string): string[] {
  const parts = normalisePath(path).split("/").filter(Boolean);
  const result: string[] = [];
  for (let length = parts.length; length > 0; length -= 1) {
    result.push(parts.slice(0, length).join("/"));
  }
  return result;
}

function isWithin(path: string, parent: string): boolean {
  const value = normalisePath(path);
  const scope = normalisePath(parent);
  return value === scope || value.startsWith(`${scope}/`);
}

function sorted(values: Iterable<string>): string[] {
  return [...values].sort((left, right) => left.localeCompare(right));
}

/**
 * Project live Cortex module snapshots into the source-faithful Big Brain model.
 *
 * Modules remain the source boundary. Their top-most ancestor is the original
 * Big Brain vault identity, so nested module refreshes cannot change file or
 * folder IDs.
 */
export function projectCortexModules(
  modules: readonly CortexModule[],
): BigBrainCorpus {
  const modulesById = new Map<CortexModuleId, CortexModule>();
  for (const module of modules) {
    if (!modulesById.has(module.id)) modulesById.set(module.id, module);
  }

  const rootCache = new Map<CortexModuleId, CortexModuleId>();
  const rootOf = (moduleId: CortexModuleId): CortexModuleId => {
    const cached = rootCache.get(moduleId);
    if (cached) return cached;
    let current = moduleId;
    const seen = new Set<CortexModuleId>();
    while (!seen.has(current)) {
      seen.add(current);
      const module = modulesById.get(current);
      if (!module?.parentId || !modulesById.has(module.parentId)) break;
      current = module.parentId;
    }
    for (const id of seen) rootCache.set(id, current);
    return current;
  };

  const filesById = new Map<string, BigBrainFile>();
  for (const module of modulesById.values()) {
    const vaultId = rootOf(module.id);
    for (const sourceFile of [...module.files].sort((left, right) =>
      left.path.localeCompare(right.path),
    )) {
      const path = normalisePath(sourceFile.path);
      if (!path.toLowerCase().endsWith(".md")) continue;
      const id = fileId(vaultId, path);
      if (filesById.has(id)) continue;
      const parsed = parseDocument(sourceFile.content);
      filesById.set(id, {
        id,
        name: fileName(path),
        path,
        content: sourceFile.content,
        body: parsed.body,
        frontmatter: parsed.frontmatter,
        wikiLinks: extractWikiLinks(sourceFile.content),
        moduleId: module.id,
        moduleTitle: module.title,
        vaultId,
        folderId: folderPath(path) ? folderId(vaultId, folderPath(path)) : null,
        source: module.source,
        visibility: module.visibility,
      });
    }
  }
  const files = [...filesById.values()].sort(
    (left, right) =>
      left.vaultId.localeCompare(right.vaultId) ||
      left.path.localeCompare(right.path),
  );

  type MutableFolder = Omit<
    BigBrainFolder,
    "fileIds" | "folderIds" | "moduleIds" | "isSubBrain" | "anchorFileId"
  > & {
    fileIds: Set<string>;
    folderIds: Set<string>;
    moduleIds: Set<CortexModuleId>;
    isSubBrain: boolean;
    anchorFileId: string | null;
  };
  const folderMap = new Map<string, MutableFolder>();
  for (const file of files) {
    const parts = folderPath(file.path).split("/").filter(Boolean);
    for (let length = 1; length <= parts.length; length += 1) {
      const path = parts.slice(0, length).join("/");
      const id = folderId(file.vaultId, path);
      let folder = folderMap.get(id);
      if (!folder) {
        const parentPath = parts.slice(0, length - 1).join("/");
        folder = {
          id,
          name: parts[length - 1] ?? path,
          path,
          vaultId: file.vaultId,
          parentId: parentPath ? folderId(file.vaultId, parentPath) : null,
          fileIds: new Set(),
          folderIds: new Set(),
          moduleIds: new Set(),
          isSubBrain: false,
          anchorFileId: null,
        };
        folderMap.set(id, folder);
      }
      folder.moduleIds.add(file.moduleId);
      if (length === parts.length) folder.fileIds.add(file.id);
    }
  }
  for (const folder of folderMap.values()) {
    if (folder.parentId)
      folderMap.get(folder.parentId)?.folderIds.add(folder.id);
    const directFiles = [...folder.fileIds]
      .map((id) => filesById.get(id))
      .filter((file): file is BigBrainFile => file !== undefined);
    const anchor =
      directFiles.find((file) => isMatchingAnchor(file, folder)) ??
      directFiles.find((file) => file.name.toLowerCase() === "index.md");
    if (anchor && !isInNonBrainSubtree(folder.path)) {
      folder.isSubBrain = true;
      folder.anchorFileId = anchor.id;
    }
  }
  const folders: BigBrainFolder[] = [...folderMap.values()]
    .map((folder) => ({
      ...folder,
      fileIds: sorted(folder.fileIds),
      folderIds: sorted(folder.folderIds),
      moduleIds: sorted(folder.moduleIds),
    }))
    .sort(
      (left, right) =>
        left.vaultId.localeCompare(right.vaultId) ||
        left.path.localeCompare(right.path),
    );

  const subBrainFolders = folders.filter((folder) => folder.isSubBrain);
  const subBrainFolderById = new Map(
    subBrainFolders.map((folder) => [folder.id, folder]),
  );
  const ownerSubBrain = (file: BigBrainFile): BigBrainFolder | undefined => {
    for (const path of ancestors(folderPath(file.path))) {
      const folder = subBrainFolderById.get(folderId(file.vaultId, path));
      if (folder) return folder;
    }
    return undefined;
  };
  const isRootBrainMetaFile = (file: BigBrainFile): boolean => {
    if (folderPath(file.path)) return false;
    const name = file.name.toLowerCase();
    return ROOT_BRAIN_META_FILES.has(name) || name.endsWith("-protocol.md");
  };
  const isSubBrainMetaFile = (file: BigBrainFile): boolean => {
    const owner = ownerSubBrain(file);
    if (!owner || folderPath(file.path) !== owner.path) return false;
    const name = file.name.toLowerCase();
    return BRAIN_META_FILES.has(name) || name.endsWith("-brain.md");
  };
  const isBrainMetaFile = (file: BigBrainFile): boolean =>
    isRootBrainMetaFile(file) || isSubBrainMetaFile(file);
  const visibleFiles = files.filter(
    (file) =>
      file.name !== ".brain-folder.md" &&
      !isBrainMetaFile(file) &&
      !isInNonBrainSubtree(file.path),
  );

  const nodes = new Map<string, BigBrainGraphNode>();
  nodes.set(BIG_BRAIN_ROOT_NODE_ID, {
    id: BIG_BRAIN_ROOT_NODE_ID,
    title: "Big Brain",
    path: "brain://root",
    weight: 1,
    vaultId: null,
    moduleId: null,
    brain: true,
  });
  const rootModules = [...modulesById.values()].filter(
    (module) => rootOf(module.id) === module.id,
  );
  for (const module of rootModules) {
    nodes.set(vaultNodeId(module.id), {
      id: vaultNodeId(module.id),
      title: module.title.toLowerCase().endsWith("brain")
        ? module.title
        : `${module.title} Brain`,
      sourceTitle: module.title,
      path: `brain://${module.id}`,
      weight: 1,
      vaultId: module.id,
      moduleId: module.id,
      subBrain: true,
    });
  }
  for (const folder of subBrainFolders) {
    const moduleId = folder.moduleIds[0] ?? null;
    nodes.set(subBrainNodeId(folder.vaultId, folder.path), {
      id: subBrainNodeId(folder.vaultId, folder.path),
      title: prettySubBrainTitle(folder.path),
      path: subBrainNodePath(folder.vaultId, folder.path),
      weight: 1,
      vaultId: folder.vaultId,
      moduleId,
      subBrain: true,
    });
  }
  for (const file of visibleFiles) {
    nodes.set(file.id, {
      id: file.id,
      title: file.name.replace(/\.md$/i, ""),
      path: file.path,
      weight: 0,
      vaultId: file.vaultId,
      moduleId: file.moduleId,
    });
  }

  const linkIndex = new Map<string, BigBrainFile[]>();
  const addLinkEntry = (key: string, file: BigBrainFile) => {
    const clean = cleanTarget(key).toLowerCase();
    if (!clean) return;
    const matches = linkIndex.get(clean) ?? [];
    if (!matches.some((match) => match.id === file.id)) matches.push(file);
    linkIndex.set(clean, matches);
  };
  for (const file of files) {
    const cleanPath = cleanTarget(file.path);
    const parts = cleanPath.split("/").filter(Boolean);
    addLinkEntry(cleanPath, file);
    addLinkEntry(file.name.replace(/\.md$/i, ""), file);
    for (let index = 1; index < parts.length; index += 1) {
      addLinkEntry(parts.slice(index).join("/"), file);
    }
  }
  const resolveLink = (
    target: string,
    source: BigBrainFile,
  ): BigBrainFile | undefined => {
    const clean = cleanTarget(target).toLowerCase();
    const withoutDotDot = clean.replace(/^(?:\.\.?\/)+/, "");
    const basename =
      withoutDotDot.split("/").filter(Boolean).at(-1) ?? withoutDotDot;
    for (const key of [clean, withoutDotDot, basename]) {
      const matches = linkIndex.get(key);
      if (!matches?.length) continue;
      return (
        matches.find((candidate) => candidate.vaultId === source.vaultId) ??
        matches[0]
      );
    }
    return undefined;
  };

  const edges: BigBrainGraphEdge[] = [];
  const edgeKeys = new Set<string>();
  const pushEdge = (edge: BigBrainGraphEdge) => {
    const key = `${edge.kind}:${edge.source}->${edge.target}`;
    if (
      edge.source === edge.target ||
      edgeKeys.has(key) ||
      !nodes.has(edge.source) ||
      !nodes.has(edge.target)
    ) {
      return;
    }
    edgeKeys.add(key);
    edges.push(edge);
    const source = nodes.get(edge.source);
    const target = nodes.get(edge.target);
    if (source) source.weight += edge.kind === "brain-map" ? 0.35 : 1;
    if (target) target.weight += edge.kind === "brain-map" ? 0.35 : 1;
  };
  for (const file of visibleFiles) {
    const seen = new Set<string>();
    for (const link of file.wikiLinks) {
      const resolved = resolveLink(link.target, file);
      let targetId: string;
      if (resolved) {
        const owner = ownerSubBrain(resolved);
        targetId = isBrainMetaFile(resolved)
          ? owner
            ? subBrainNodeId(owner.vaultId, owner.path)
            : vaultNodeId(resolved.vaultId)
          : resolved.id;
      } else {
        if (
          link.target
            .toLowerCase()
            .split(/[\\/]/)
            .some((part) => NON_BRAIN_SUBTREES.has(part))
        ) {
          continue;
        }
        targetId = `unresolved:${link.target}`;
        if (!nodes.has(targetId)) {
          nodes.set(targetId, {
            id: targetId,
            title: link.target.split("/").at(-1) ?? link.target,
            path: link.target,
            weight: 0,
            vaultId: file.vaultId,
            moduleId: file.moduleId,
            unresolved: true,
          });
        }
      }
      if (seen.has(targetId)) continue;
      seen.add(targetId);
      pushEdge({
        id: `wiki:${file.id}->${targetId}`,
        source: file.id,
        target: targetId,
        kind: "wiki",
        unresolved: resolved === undefined,
      });
    }
  }

  for (const module of rootModules) {
    pushEdge({
      id: `brain-map:${BIG_BRAIN_ROOT_NODE_ID}->${vaultNodeId(module.id)}`,
      source: BIG_BRAIN_ROOT_NODE_ID,
      target: vaultNodeId(module.id),
      kind: "brain-map",
    });
  }
  for (const folder of subBrainFolders) {
    const parent = ancestors(folder.path)
      .slice(1)
      .map((path) => subBrainFolderById.get(folderId(folder.vaultId, path)))
      .find((candidate) => candidate !== undefined);
    const source = parent
      ? subBrainNodeId(parent.vaultId, parent.path)
      : vaultNodeId(folder.vaultId);
    pushEdge({
      id: `brain-map:${source}->${subBrainNodeId(folder.vaultId, folder.path)}`,
      source,
      target: subBrainNodeId(folder.vaultId, folder.path),
      kind: "brain-map",
    });
  }
  for (const file of visibleFiles) {
    const owner = ownerSubBrain(file);
    const source = owner
      ? subBrainNodeId(owner.vaultId, owner.path)
      : vaultNodeId(file.vaultId);
    pushEdge({
      id: `brain-anchor:${source}->${file.id}`,
      source,
      target: file.id,
      kind: "brain-map",
      brainAnchor: true,
    });
  }

  const scopes: BigBrainScope[] = [];
  const visibleNodeIds = new Set(visibleFiles.map((file) => file.id));
  const descendantsByModule = new Map<CortexModuleId, Set<CortexModuleId>>();
  for (const module of modulesById.values()) {
    const descendants = new Set<CortexModuleId>([module.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const candidate of modulesById.values()) {
        if (
          candidate.parentId &&
          descendants.has(candidate.parentId) &&
          !descendants.has(candidate.id)
        ) {
          descendants.add(candidate.id);
          changed = true;
        }
      }
    }
    descendantsByModule.set(module.id, descendants);
  }
  for (const module of rootModules) {
    scopes.push({
      id: `vault:${module.id}`,
      type: "vault",
      vaultId: module.id,
      moduleId: module.id,
      folderPath: null,
      nodeIds: sorted(
        visibleFiles
          .filter((file) => file.vaultId === module.id)
          .map((file) => file.id),
      ),
    });
  }
  for (const module of modulesById.values()) {
    const descendants =
      descendantsByModule.get(module.id) ??
      new Set<CortexModuleId>([module.id]);
    scopes.push({
      id: `module:${module.id}`,
      type: "module",
      vaultId: rootOf(module.id),
      moduleId: module.id,
      folderPath: null,
      nodeIds: sorted(
        visibleFiles
          .filter((file) => descendants.has(file.moduleId))
          .map((file) => file.id),
      ),
    });
  }
  for (const folder of folders) {
    scopes.push({
      id: `folder:${folder.vaultId}:${folder.path}`,
      type: "folder",
      vaultId: folder.vaultId,
      moduleId: folder.moduleIds[0] ?? null,
      folderPath: folder.path,
      nodeIds: sorted(
        visibleFiles
          .filter(
            (file) =>
              file.vaultId === folder.vaultId &&
              isWithin(file.path, folder.path) &&
              visibleNodeIds.has(file.id),
          )
          .map((file) => file.id),
      ),
    });
  }
  for (const file of visibleFiles) {
    scopes.push({
      id: `file:${file.id}`,
      type: "file",
      vaultId: file.vaultId,
      moduleId: file.moduleId,
      folderPath: folderPath(file.path) || null,
      nodeIds: [file.id],
    });
  }

  return {
    files: files.filter((file) => file.name !== ".brain-folder.md"),
    folders: folders.map((folder) => ({
      ...folder,
      fileIds: folder.fileIds.filter(
        (id) => filesById.get(id)?.name !== ".brain-folder.md",
      ),
    })),
    rootFolderIds: sorted(
      folders
        .filter((folder) => folder.parentId === null)
        .map((folder) => folder.id),
    ),
    nodes: [...nodes.values()],
    edges,
    scopes,
  };
}
