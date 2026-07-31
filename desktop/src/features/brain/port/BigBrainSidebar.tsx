import {
  Brain,
  ChevronDown,
  ChevronRight,
  FileText,
  FolderOpen,
} from "lucide-react";
import { useMemo, useState } from "react";

import { cn } from "@/shared/lib/cn";

import type {
  BigBrainCorpus,
  BigBrainFile,
  BigBrainFolder,
} from "./bigBrainProjection.ts";

export const BIG_BRAIN_SIDEBAR_ROOT_ID = "brain:root";

export type BigBrainSidebarBranch = {
  folder: BigBrainFolder;
  title: string;
  scopeId: string;
  anchorFile: BigBrainFile | null;
  files: readonly BigBrainFile[];
  children: readonly BigBrainSidebarBranch[];
  promoted: boolean;
  vaultRoot: boolean;
};

export type BigBrainSidebarVault = {
  id: string;
  title: string;
  scopeId: string;
  homeFiles: readonly BigBrainFile[];
};

export type BigBrainSidebarModel = {
  vaults: readonly BigBrainSidebarVault[];
  sections: readonly BigBrainSidebarBranch[];
};

function titleFromPath(path: string): string {
  const segment = path.split("/").filter(Boolean).at(-1) ?? path;
  const base = segment
    .replace(/-brain$/i, "")
    .replace(/[-_]+/g, " ")
    .trim();
  const title = base.charAt(0).toUpperCase() + base.slice(1);
  return /(^|\/)cortex(\/|$)/i.test(path) ? title : `${title} Brain`;
}

function fileTitle(file: BigBrainFile): string {
  return file.name.replace(/\.md$/i, "");
}

function vaultTitle(
  corpus: BigBrainCorpus,
  vaultId: string,
  root?: BigBrainFolder,
): string {
  const node = corpus.nodes.find(
    (entry) => entry.id === `brain:vault:${vaultId}`,
  );
  return (node?.title ?? (root ? titleFromPath(root.path) : "Brain")).replace(
    / Brain$/i,
    "",
  );
}

function comparableTitle(value: string): string {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, "");
}

function homeFilesForVault(
  corpus: BigBrainCorpus,
  vaultId: string,
  title: string,
  wrapperRoot: BigBrainFolder | null,
  filesById: ReadonlyMap<string, BigBrainFile>,
): BigBrainFile[] {
  const slug = title
    .toLocaleLowerCase()
    .replace(/\.md$/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const names = new Set([
    `${slug}.md`,
    `${slug}-brain.md`,
    `${slug}-protocol.md`,
    "brain_protocol.md",
    "index.md",
  ]);
  const result = corpus.files.filter(
    (file) =>
      file.vaultId === vaultId &&
      file.folderId === null &&
      names.has(file.name.toLocaleLowerCase()),
  );
  if (wrapperRoot?.anchorFileId) {
    const anchor = filesById.get(wrapperRoot.anchorFileId);
    if (anchor && !result.some((file) => file.id === anchor.id)) {
      result.push(anchor);
    }
  }
  return result;
}

/**
 * Source-faithful sidebar projection from the immutable Big Brain corpus.
 *
 * The original app promotes only the top-most anchored folders under a vault
 * root. Nested Sub-Brains remain expandable descendants of that promoted row.
 */
export function buildBigBrainSidebarModel(
  corpus: BigBrainCorpus,
): BigBrainSidebarModel {
  const foldersById = new Map(
    corpus.folders.map((folder) => [folder.id, folder]),
  );
  const filesById = new Map(corpus.files.map((file) => [file.id, file]));
  const branch = (
    folder: BigBrainFolder,
    promoted: boolean,
    vaultRoot: boolean,
  ): BigBrainSidebarBranch => {
    const anchorFile =
      !vaultRoot && folder.anchorFileId
        ? (filesById.get(folder.anchorFileId) ?? null)
        : null;
    return {
      folder,
      title: folder.isSubBrain
        ? titleFromPath(folder.path).replace(
            / Brain$/i,
            /cortex/i.test(vaultTitle(corpus, folder.vaultId)) ? "" : " Brain",
          )
        : folder.name,
      scopeId: vaultRoot ? `vault:${folder.vaultId}` : folder.id,
      anchorFile,
      files: folder.fileIds
        .filter((id) => id !== anchorFile?.id)
        .map((id) => filesById.get(id))
        .filter((file): file is BigBrainFile => file !== undefined),
      children: folder.folderIds
        .map((id) => foldersById.get(id))
        .filter((child): child is BigBrainFolder => child !== undefined)
        .map((child) => branch(child, false, false)),
      promoted,
      vaultRoot,
    };
  };

  const vaults: BigBrainSidebarVault[] = [];
  const sections: BigBrainSidebarBranch[] = [];

  const roots = corpus.rootFolderIds
    .map((id) => foldersById.get(id))
    .filter((folder): folder is BigBrainFolder => folder !== undefined);
  const vaultIds = [...new Set(roots.map((folder) => folder.vaultId))].sort();

  for (const vaultId of vaultIds) {
    const vaultRoots = roots.filter((folder) => folder.vaultId === vaultId);
    const title = vaultTitle(corpus, vaultId, vaultRoots[0]);
    const wrapperRoot =
      vaultRoots.length === 1 &&
      comparableTitle(vaultRoots[0]?.name ?? "") === comparableTitle(title)
        ? (vaultRoots[0] ?? null)
        : null;
    const anchoredFolders = corpus.folders.filter(
      (folder) =>
        folder.vaultId === vaultId &&
        folder.isSubBrain &&
        folder.id !== wrapperRoot?.id,
    );
    const promoted = anchoredFolders.filter(
      (folder) =>
        !anchoredFolders.some(
          (candidate) =>
            candidate.id !== folder.id &&
            folder.path.startsWith(`${candidate.path}/`),
        ),
    );

    vaults.push({
      id: vaultId,
      title,
      scopeId: `vault:${vaultId}`,
      homeFiles: homeFilesForVault(
        corpus,
        vaultId,
        title,
        wrapperRoot,
        filesById,
      ),
    });

    if (promoted.length === 0) {
      sections.push(
        ...vaultRoots.map((root) =>
          branch(root, true, vaultRoots.length === 1),
        ),
      );
    } else {
      sections.push(...promoted.map((folder) => branch(folder, true, false)));
    }
  }

  return { vaults, sections };
}

export type BigBrainSidebarProps = {
  corpus: BigBrainCorpus;
  selectedDocumentId?: string | null;
  activeScopeId?: string | null;
  defaultExpandedIds?: readonly string[];
  onDocumentSelect: (documentId: string) => void;
  onScopeSelect: (scopeId: string | null) => void;
  onHoverScope: (scopeId: string | null) => void;
};

type BranchProps = Omit<
  BigBrainSidebarProps,
  "corpus" | "defaultExpandedIds"
> & {
  branch: BigBrainSidebarBranch;
  depth: number;
  expandedIds: ReadonlySet<string>;
  onToggle: (id: string) => void;
};

function SidebarBranch({
  branch,
  depth,
  selectedDocumentId,
  activeScopeId,
  onDocumentSelect,
  onScopeSelect,
  onHoverScope,
  expandedIds,
  onToggle,
}: BranchProps) {
  const expanded = expandedIds.has(branch.folder.id);
  const FolderIcon = branch.folder.isSubBrain ? Brain : FolderOpen;
  const selectBranch = () => {
    if (branch.anchorFile) onDocumentSelect(branch.anchorFile.id);
    else onScopeSelect(branch.scopeId);
  };

  return (
    <div data-sidebar-branch={branch.folder.id}>
      <div
        data-scope-id={branch.scopeId}
        className={cn(
          "group flex min-w-0 items-center rounded-lg py-0.5 pr-1",
          activeScopeId === branch.scopeId
            ? "bg-accent text-accent-foreground"
            : "text-foreground hover:bg-muted/70",
        )}
        style={{ paddingLeft: `${0.5 + depth * 0.875}rem` }}
      >
        <button
          type="button"
          className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
          aria-label={`${expanded ? "Collapse" : "Expand"} ${branch.title}`}
          aria-expanded={expanded}
          onClick={() => onToggle(branch.folder.id)}
          onMouseEnter={() => onHoverScope(branch.scopeId)}
          onMouseLeave={() => onHoverScope(null)}
        >
          {expanded ? (
            <ChevronDown className="size-3.5" />
          ) : (
            <ChevronRight className="size-3.5" />
          )}
        </button>
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1 text-left text-sm focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
          onClick={selectBranch}
          onMouseEnter={() => onHoverScope(branch.scopeId)}
          onMouseLeave={() => onHoverScope(null)}
          title={branch.title}
        >
          <FolderIcon
            className={cn(
              "size-4 shrink-0",
              branch.folder.isSubBrain
                ? "text-primary"
                : "text-muted-foreground",
            )}
          />
          <span
            className={cn(
              "truncate",
              branch.folder.isSubBrain && "font-medium",
            )}
          >
            {branch.title}
          </span>
        </button>
      </div>

      {expanded ? (
        <div>
          {branch.children.map((child) => (
            <SidebarBranch
              key={child.folder.id}
              branch={child}
              depth={depth + 1}
              selectedDocumentId={selectedDocumentId}
              activeScopeId={activeScopeId}
              onDocumentSelect={onDocumentSelect}
              onScopeSelect={onScopeSelect}
              onHoverScope={onHoverScope}
              expandedIds={expandedIds}
              onToggle={onToggle}
            />
          ))}
          {branch.files.map((file) => {
            const selected = selectedDocumentId === file.id;
            const scopeId = `file:${file.id}`;
            return (
              <button
                key={file.id}
                type="button"
                data-scope-id={scopeId}
                className={cn(
                  "flex w-full min-w-0 items-center gap-2 rounded-lg py-1.5 pr-2 text-left text-sm focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring",
                  selected
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
                style={{ paddingLeft: `${2.375 + depth * 0.875}rem` }}
                aria-current={selected ? "page" : undefined}
                onClick={() => onDocumentSelect(file.id)}
                onMouseEnter={() => onHoverScope(scopeId)}
                onMouseLeave={() => onHoverScope(null)}
                title={file.path}
              >
                <FileText className="size-3.5 shrink-0" />
                <span className="truncate">{fileTitle(file)}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export function BigBrainSidebar({
  corpus,
  selectedDocumentId = null,
  activeScopeId = null,
  defaultExpandedIds = [],
  onDocumentSelect,
  onScopeSelect,
  onHoverScope,
}: BigBrainSidebarProps) {
  const model = useMemo(() => buildBigBrainSidebarModel(corpus), [corpus]);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set(defaultExpandedIds),
  );
  const brainExpanded = expandedIds.has(BIG_BRAIN_SIDEBAR_ROOT_ID);
  const toggle = (id: string) => {
    setExpandedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <nav
      aria-label="Big Brain navigation"
      className="flex min-h-0 flex-1 flex-col overflow-y-auto p-2"
    >
      <div className="mb-2 rounded-xl border border-border/70 bg-card/60 p-1">
        <div className="flex items-center">
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-left font-semibold text-sm hover:bg-muted/70 focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
            onClick={() => onScopeSelect(null)}
            onMouseEnter={() => onHoverScope(BIG_BRAIN_SIDEBAR_ROOT_ID)}
            onMouseLeave={() => onHoverScope(null)}
          >
            <Brain className="size-4 text-primary" />
            <span>Big Brain</span>
          </button>
          <button
            type="button"
            className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
            aria-label={`${brainExpanded ? "Collapse" : "Expand"} Big Brain`}
            aria-expanded={brainExpanded}
            onClick={() => toggle(BIG_BRAIN_SIDEBAR_ROOT_ID)}
            onMouseEnter={() => onHoverScope(BIG_BRAIN_SIDEBAR_ROOT_ID)}
            onMouseLeave={() => onHoverScope(null)}
          >
            {brainExpanded ? (
              <ChevronDown className="size-3.5" />
            ) : (
              <ChevronRight className="size-3.5" />
            )}
          </button>
        </div>

        {brainExpanded ? (
          <div className="border-border/60 border-t px-1 pt-1">
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-muted-foreground text-sm hover:bg-muted hover:text-foreground"
              onClick={() => onScopeSelect(BIG_BRAIN_SIDEBAR_ROOT_ID)}
            >
              <FileText className="size-3.5" />
              <span>Big Brain</span>
            </button>
            {model.vaults.map((vault) => (
              <div key={vault.id} className="mt-1">
                <div className="px-2 py-1 font-medium text-muted-foreground text-xs">
                  {vault.title}
                </div>
                {vault.homeFiles.length === 0 ? (
                  <div className="px-2 py-1 text-muted-foreground/70 text-xs">
                    No Brain file found
                  </div>
                ) : (
                  vault.homeFiles.map((file) => (
                    <button
                      key={file.id}
                      type="button"
                      data-scope-id={`file:${file.id}`}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-muted-foreground text-sm hover:bg-muted hover:text-foreground"
                      onClick={() => onDocumentSelect(file.id)}
                      onMouseEnter={() => onHoverScope(`file:${file.id}`)}
                      onMouseLeave={() => onHoverScope(null)}
                    >
                      <FileText className="size-3.5" />
                      <span className="truncate">{fileTitle(file)}</span>
                    </button>
                  ))
                )}
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div className="space-y-1">
        {model.sections.map((section) => (
          <SidebarBranch
            key={section.folder.id}
            branch={section}
            depth={0}
            selectedDocumentId={selectedDocumentId}
            activeScopeId={activeScopeId}
            onDocumentSelect={onDocumentSelect}
            onScopeSelect={onScopeSelect}
            onHoverScope={onHoverScope}
            expandedIds={expandedIds}
            onToggle={toggle}
          />
        ))}
      </div>
    </nav>
  );
}
