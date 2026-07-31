import type { CortexModule } from "./cortexModule.ts";
import { importCortex, type CortexVaultImportResult } from "./readCortex.ts";

/** Stable module identity for the user's imported local Cortex vault. */
export const PERSONAL_CORTEX_MODULE_ID = "personal-cortex";

/** Injectable native import boundary used by the personal-module adapter. */
export type CortexVaultImporter = (
  path: string,
) => Promise<CortexVaultImportResult>;

const FIRST_HEADING = /^#\s+(.+)$/m;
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

function normalisePath(path: string): string {
  return path.replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
}

function folderOf(path: string): string {
  const parts = normalisePath(path).split("/");
  parts.pop();
  return parts.join("/");
}

function isCuratedPath(path: string): boolean {
  return !normalisePath(path)
    .split("/")
    .some((part) => NON_BRAIN_SUBTREES.has(part.toLowerCase()));
}

function isAnchor(path: string): boolean {
  const normalised = normalisePath(path);
  const parts = normalised.split("/");
  if (parts.length < 2) return false;
  const fileName = parts.at(-1)?.toLowerCase();
  const folderName = parts.at(-2)?.toLowerCase();
  if (!fileName || !folderName) return false;
  const expected = folderName.endsWith("-brain")
    ? `${folderName}.md`
    : `${folderName}-brain.md`;
  return fileName === "index.md" || fileName === expected;
}

function moduleId(folder: string): string {
  return `${PERSONAL_CORTEX_MODULE_ID}:${folder}`;
}

function fallbackTitle(folder: string): string {
  const basename = folder.split("/").at(-1) ?? folder;
  return basename
    .replace(/-brain$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function ownerFolder(path: string, anchorFolders: ReadonlySet<string>): string {
  const parts = folderOf(path).split("/").filter(Boolean);
  for (let length = parts.length; length > 0; length -= 1) {
    const candidate = parts.slice(0, length).join("/");
    if (anchorFolders.has(candidate)) return candidate;
  }
  return "";
}

/** Derive the module tree represented by a vault's folder anchors. */
export function derivePersonalCortexModules(
  files: readonly CortexVaultImportResult["files"][number][],
): CortexModule[] {
  const curatedFiles = files
    .filter((file) => isCuratedPath(file.path))
    .map((file) => ({ ...file, path: normalisePath(file.path) }));
  const anchorsByFolder = new Map(
    curatedFiles
      .filter((file) => isAnchor(file.path))
      .map((file) => [folderOf(file.path), file]),
  );
  const anchorFolders = new Set(anchorsByFolder.keys());
  const ownedFiles = new Map<string, typeof curatedFiles>();

  for (const file of curatedFiles) {
    const owner = ownerFolder(file.path, anchorFolders);
    const owned = ownedFiles.get(owner) ?? [];
    owned.push(file);
    ownedFiles.set(owner, owned);
  }

  const root: CortexModule = {
    id: PERSONAL_CORTEX_MODULE_ID,
    title: "Cortex",
    parentId: null,
    source: "local",
    visibility: "private",
    files: ownedFiles.get("") ?? [],
  };

  const modules = [...anchorFolders].sort().map((folder): CortexModule => {
    const parts = folder.split("/");
    let parentId = PERSONAL_CORTEX_MODULE_ID;
    for (let length = parts.length - 1; length > 0; length -= 1) {
      const ancestor = parts.slice(0, length).join("/");
      if (anchorFolders.has(ancestor)) {
        parentId = moduleId(ancestor);
        break;
      }
    }
    const anchor = anchorsByFolder.get(folder);
    return {
      id: moduleId(folder),
      title:
        FIRST_HEADING.exec(anchor?.content ?? "")?.[1]?.trim() ||
        fallbackTitle(folder),
      parentId,
      source: "local",
      visibility: "private",
      files: ownedFiles.get(folder) ?? [],
    };
  });

  return [root, ...modules];
}

/**
 * Import an existing vault as the user's stable Cortex module tree.
 *
 * Markdown content is never rewritten or copied. Curated folder anchors shape
 * navigation, while source/code/archive subtrees stay outside the composition.
 */
export async function importPersonalCortex(
  path: string,
  importer: CortexVaultImporter = importCortex,
): Promise<CortexModule[]> {
  const result = await importer(path);
  return derivePersonalCortexModules(result.files);
}
