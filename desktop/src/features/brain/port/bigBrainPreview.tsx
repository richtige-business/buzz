import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { FileText, X } from "lucide-react";
import { useMemo } from "react";

import {
  BIG_BRAIN_ROOT_NODE_ID,
  type BigBrainCorpus,
  type BigBrainFile,
  type BigBrainGraphNode,
} from "./bigBrainProjection.ts";

const REDUNDANT_SIGNATURE_PROPERTIES = new Set([
  "created_by_name",
  "created_by_type",
  "updated_by_name",
  "updated_by_type",
  "last_change_actor",
  "last_change_actor_name",
  "last_change_actor_type",
]);
const BRAIN_META_FILES = new Set(["index.md", "log.md", "agent_start.md"]);
const WIKI_LINK_MD_PATTERN = /\[\[([^\]|#]+)(?:#[^\]|]*)?((?:\|[^\]]*)?)\]\]/g;

export type BigBrainPreviewProperty = {
  key: string;
  value: string;
};

export type BigBrainPreview =
  | {
      kind: "document";
      id: string;
      title: string;
      pathLabel: string;
      file: BigBrainFile;
      properties: readonly BigBrainPreviewProperty[];
      markdown: string;
    }
  | {
      kind: "brain-map";
      id: string;
      title: "Big Brain";
      pathLabel: "brain://big-brain";
      markdown: string;
      brains: readonly {
        nodeId: string;
        title: string;
        path: string;
        homeFileId: string | null;
      }[];
    }
  | {
      kind: "sub-brain";
      id: string;
      title: string;
      pathLabel: string;
      homeFileId: string | null;
      visibleFileCount: number;
      metaFiles: readonly BigBrainFile[];
    };

function formatPreviewValue(value: unknown): string {
  if (Array.isArray(value))
    return value.length > 0 ? value.join(", ") : "No value";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (value === null || value === undefined || value === "") return "No value";
  return String(value);
}

export function wikiLinksToMarkdown(body: string): string {
  return body.replace(WIKI_LINK_MD_PATTERN, (_match, target, aliasPart) => {
    const alias = aliasPart ? aliasPart.slice(1).trim() : target.trim();
    return `[${alias}](wiki:${encodeURIComponent(target.trim())})`;
  });
}

function normaliseLink(value: string): string {
  return value.toLocaleLowerCase().replace(/[-\s]+/g, "-");
}

/** Exact GraphPreviewPanel wiki-link resolution order from Big Brain. */
export function resolveGraphWikiLink(
  target: string,
  files: readonly BigBrainFile[],
): string | null {
  const cleaned = target
    .replace(/#.*$/, "")
    .trim()
    .replace(/\.md$/i, "")
    .replace(/^\/+/, "");
  if (!cleaned) return null;
  const cleanedNormal = normaliseLink(cleaned);
  const segments = cleaned.split("/").filter(Boolean);
  const basename = segments.at(-1) ?? cleaned;
  const basenameNormal = normaliseLink(basename);

  for (const file of files) {
    const pathNormal = normaliseLink(file.path.replace(/\.md$/i, ""));
    if (
      pathNormal === cleanedNormal ||
      pathNormal.endsWith(`/${cleanedNormal}`)
    ) {
      return file.id;
    }
  }
  for (const file of files) {
    const pathNormal = normaliseLink(file.path.replace(/\.md$/i, ""));
    if (!pathNormal.endsWith("/skill")) continue;
    const directoryNormal = pathNormal.slice(0, -"/skill".length);
    if (
      directoryNormal === cleanedNormal ||
      directoryNormal.endsWith(`/${cleanedNormal}`)
    ) {
      return file.id;
    }
  }
  for (const file of files) {
    const fileBasename = normaliseLink(file.name.replace(/\.md$/i, ""));
    if (fileBasename === basenameNormal) return file.id;
  }
  return null;
}

function subBrainPath(node: BigBrainGraphNode): string | null {
  if (!node.id.startsWith("subbrain:") || !node.vaultId) return null;
  const prefix = `subbrain:${node.vaultId}:`;
  return node.id.startsWith(prefix) ? node.id.slice(prefix.length) : null;
}

function directMetaFiles(
  corpus: BigBrainCorpus,
  node: BigBrainGraphNode,
): BigBrainFile[] {
  const path = subBrainPath(node);
  return corpus.files
    .filter((file) => {
      if (file.vaultId !== node.vaultId) return false;
      const parts = file.path.split("/");
      const fileFolder = parts.slice(0, -1).join("/");
      if ((path ?? "") !== fileFolder) return false;
      const name = file.name.toLocaleLowerCase();
      return (
        BRAIN_META_FILES.has(name) ||
        name.endsWith("-brain.md") ||
        name.endsWith("-protocol.md") ||
        name === "brain_protocol.md"
      );
    })
    .sort((left, right) => {
      const order = (file: BigBrainFile) => {
        const name = file.name.toLocaleLowerCase();
        if (name.endsWith("-brain.md")) return 0;
        if (name === "agent_start.md") return 1;
        if (name === "log.md") return 2;
        if (name === "index.md") return 3;
        return 4;
      };
      return order(left) - order(right) || left.path.localeCompare(right.path);
    });
}

function homeFileIdForNode(
  corpus: BigBrainCorpus,
  node: BigBrainGraphNode,
): string | null {
  const path = subBrainPath(node);
  if (path) {
    return (
      corpus.folders.find(
        (folder) => folder.vaultId === node.vaultId && folder.path === path,
      )?.anchorFileId ?? null
    );
  }
  const metaFiles = directMetaFiles(corpus, node);
  return (
    metaFiles.find((file) =>
      file.name.toLocaleLowerCase().endsWith("-brain.md"),
    )?.id ??
    metaFiles.find(
      (file) => file.name.toLocaleLowerCase() === "brain_protocol.md",
    )?.id ??
    metaFiles[0]?.id ??
    null
  );
}

function centralBrainReadme(
  brains: readonly { title: string; path: string }[],
): string {
  const brainLines =
    brains.length === 0
      ? "- No Sub-Brains loaded yet."
      : brains.map((brain) => `- ${brain.title}: [[${brain.path}]]`).join("\n");
  return `# Big Brain

This is the global Agent Navigation Contract for the entire Big Brain system. It tells humans and agents how to enter the knowledge graph, find the right Sub-Brain, and maintain the system without losing structure.

## Purpose

The Big Brain coordinates all loaded Sub-Brains. It is the global map, operating manual, and agent entry point.

## Loaded Sub-Brains
${brainLines}

## Agent Start Here
1. Read this Big Brain node.
2. Choose the owning Sub-Brain.
3. Follow the Markdown wiki links as the durable knowledge structure.`;
}

export function buildBigBrainPreview(
  corpus: BigBrainCorpus,
  nodeId: string | null,
): BigBrainPreview | null {
  if (!nodeId) return null;
  const file = corpus.files.find((candidate) => candidate.id === nodeId);
  if (file) {
    return {
      kind: "document",
      id: file.id,
      title: file.name.replace(/\.md$/i, ""),
      pathLabel: `${file.moduleTitle} / ${file.path}`,
      file,
      properties: Object.entries(file.frontmatter)
        .filter(([key]) => !REDUNDANT_SIGNATURE_PROPERTIES.has(key))
        .map(([key, value]) => ({ key, value: formatPreviewValue(value) })),
      markdown: wikiLinksToMarkdown(file.body || "_Empty file._"),
    };
  }

  const node = corpus.nodes.find((candidate) => candidate.id === nodeId);
  if (!node) return null;
  if (node.id === BIG_BRAIN_ROOT_NODE_ID || node.brain) {
    const directNodeIds = new Set(
      corpus.edges
        .filter(
          (edge) =>
            edge.kind === "brain-map" &&
            !edge.brainAnchor &&
            edge.source === node.id,
        )
        .map((edge) => edge.target),
    );
    const brains = corpus.nodes
      .filter(
        (candidate) => directNodeIds.has(candidate.id) && candidate.subBrain,
      )
      .map((candidate) => ({
        nodeId: candidate.id,
        title: candidate.title,
        path: candidate.path,
        homeFileId: homeFileIdForNode(corpus, candidate),
      }));
    return {
      kind: "brain-map",
      id: node.id,
      title: "Big Brain",
      pathLabel: "brain://big-brain",
      markdown: centralBrainReadme(brains),
      brains,
    };
  }
  if (!node.subBrain) return null;

  const path = subBrainPath(node);
  const metaFiles = directMetaFiles(corpus, node);
  const visibleFileCount = corpus.files.filter(
    (candidate) =>
      candidate.vaultId === node.vaultId &&
      (!path || candidate.path.startsWith(`${path}/`)) &&
      !metaFiles.some((metaFile) => metaFile.id === candidate.id),
  ).length;
  return {
    kind: "sub-brain",
    id: node.id,
    title: node.title.toLocaleLowerCase().endsWith("brain")
      ? node.title
      : `${node.title} Brain`,
    pathLabel: node.path,
    homeFileId: homeFileIdForNode(corpus, node),
    visibleFileCount,
    metaFiles,
  };
}

function PanelShell({
  path,
  title,
  onClose,
  children,
  actions,
}: {
  path: string;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <aside className="absolute inset-y-4 right-4 z-20 flex w-[min(24rem,38vw)] flex-col overflow-hidden rounded-xl border border-border bg-background/95 text-foreground shadow-xl backdrop-blur">
      <div className="flex items-start gap-3 border-b border-border px-4 py-3">
        <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-muted-foreground">{path}</p>
          <h2 className="truncate text-base font-semibold">{title}</h2>
        </div>
        <button
          type="button"
          className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={onClose}
          aria-label="Close preview"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="prose prose-sm min-h-0 flex-1 overflow-auto px-4 py-3 text-foreground prose-headings:text-foreground prose-p:text-foreground prose-strong:text-foreground">
        {children}
      </div>
      <div className="flex justify-end gap-2 border-t border-border p-3">
        <button
          type="button"
          className="rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={onClose}
        >
          Close
        </button>
        {actions}
      </div>
    </aside>
  );
}

export function BigBrainPreviewPanel({
  preview,
  corpus,
  onClose,
  onPreview,
  onOpenDocument,
}: {
  preview: BigBrainPreview;
  corpus: BigBrainCorpus;
  onClose: () => void;
  onPreview: (nodeId: string) => void;
  onOpenDocument: (fileId: string) => void;
}) {
  const markdownComponents = useMemo(
    () => ({
      a({
        href,
        children,
        ...rest
      }: React.AnchorHTMLAttributes<HTMLAnchorElement>) {
        if (href?.startsWith("wiki:")) {
          const target = decodeURIComponent(href.slice("wiki:".length));
          const nodeId = resolveGraphWikiLink(target, corpus.files);
          return (
            <button
              type="button"
              className="font-medium text-primary underline underline-offset-2 disabled:cursor-default disabled:opacity-50"
              title={nodeId ? `Go to: ${target}` : `Unresolved link: ${target}`}
              disabled={!nodeId}
              onClick={nodeId ? () => onPreview(nodeId) : undefined}
            >
              {children}
            </button>
          );
        }
        return (
          <a href={href} target="_blank" rel="noreferrer noopener" {...rest}>
            {children}
          </a>
        );
      },
    }),
    [corpus.files, onPreview],
  );
  const wikiUrlTransform = (url: string) =>
    url.startsWith("wiki:") ? url : defaultUrlTransform(url);

  if (preview.kind === "document") {
    return (
      <PanelShell
        path={preview.pathLabel}
        title={preview.title}
        onClose={onClose}
        actions={
          <button
            type="button"
            className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            onClick={() => onOpenDocument(preview.id)}
          >
            Open in editor
          </button>
        }
      >
        {preview.properties.length > 0 ? (
          <dl className="mb-4 grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-x-3 gap-y-2 rounded-lg border border-border bg-muted/30 p-3 text-sm">
            {preview.properties.map((property) => (
              <div className="contents" key={property.key}>
                <dt className="truncate text-muted-foreground">
                  {property.key}
                </dt>
                <dd className="m-0 font-medium text-foreground">
                  {property.value}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          urlTransform={wikiUrlTransform}
          components={markdownComponents}
        >
          {preview.markdown}
        </ReactMarkdown>
      </PanelShell>
    );
  }
  if (preview.kind === "brain-map") {
    return (
      <PanelShell
        path={preview.pathLabel}
        title={preview.title}
        onClose={onClose}
      >
        <ReactMarkdown remarkPlugins={[remarkGfm]}>
          {preview.markdown}
        </ReactMarkdown>
        <div className="grid gap-2">
          {preview.brains.map((brain) =>
            brain.homeFileId ? (
              <button
                key={brain.nodeId}
                type="button"
                className="rounded-md border border-border px-3 py-2 text-left text-sm font-medium hover:bg-muted"
                onClick={() => onOpenDocument(brain.homeFileId ?? "")}
              >
                {brain.title}: {brain.path}
              </button>
            ) : (
              <button
                key={brain.nodeId}
                type="button"
                className="rounded-md border border-border px-3 py-2 text-left text-sm font-medium hover:bg-muted"
                onClick={() => onPreview(brain.nodeId)}
              >
                {brain.title}
              </button>
            ),
          )}
        </div>
      </PanelShell>
    );
  }
  return (
    <PanelShell
      path={preview.pathLabel}
      title={preview.title}
      onClose={onClose}
    >
      <p>
        This is the anchor node for all Markdown files inside this Sub-Brain.
      </p>
      <p>Visible content files: {preview.visibleFileCount}</p>
      <p>Internal agent files: {preview.metaFiles.length}</p>
      {preview.homeFileId ? (
        <button
          type="button"
          className="rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-muted"
          onClick={() => onOpenDocument(preview.homeFileId ?? "")}
        >
          Open Brain home
        </button>
      ) : null}
      {preview.metaFiles.length > 0 ? (
        <div className="mt-4 grid gap-2">
          <h3 className="text-sm font-semibold">Internal Brain Files</h3>
          {preview.metaFiles.map((file) => (
            <button
              type="button"
              className="rounded-md border border-border px-3 py-2 text-left text-sm hover:bg-muted"
              key={file.id}
              onClick={() => onOpenDocument(file.id)}
            >
              {file.path}
            </button>
          ))}
        </div>
      ) : null}
    </PanelShell>
  );
}
