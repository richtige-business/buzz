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

/**
 * Source-faithful Markdown hierarchy expressed through Buzz's semantic theme
 * tokens. This deliberately avoids Tailwind Typography: Buzz does not load
 * that plugin, so `prose` would leave the Big Brain preview unstyled.
 */
export const BIG_BRAIN_MARKDOWN_CLASS = [
  "big-brain-markdown min-w-0 text-sm leading-7 text-foreground",
  "[&_h1]:mb-2 [&_h1]:mt-6 [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:tracking-tight",
  "[&_h2]:mb-2 [&_h2]:mt-6 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:tracking-tight",
  "[&_h3]:mb-2 [&_h3]:mt-5 [&_h3]:text-lg [&_h3]:font-bold [&_h3]:tracking-tight",
  "[&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6",
  "[&_li]:my-1 [&_strong]:font-semibold",
  "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-sm",
  "[&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-4 [&_pre_code]:bg-transparent [&_pre_code]:p-0",
  "[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2",
  "[&_blockquote]:my-3 [&_blockquote]:border-l-[0.1875rem] [&_blockquote]:border-border [&_blockquote]:pl-4 [&_blockquote]:text-muted-foreground",
  "[&_table]:my-4 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-border [&_th]:bg-muted/50 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_td]:border [&_td]:border-border [&_td]:px-3 [&_td]:py-2",
].join(" ");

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

function brainFileNameForWiki(vaultName: string): string {
  const slug = vaultName
    .toLocaleLowerCase()
    .replace(/\.md$/i, "")
    .replace(/[/:\\?%*"<>|]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return `${slug.endsWith("-brain") ? slug : `${slug}-brain`}.md`;
}

/** Exact buildCentralBrainReadme contract from the original Big Brain app. */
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

The Big Brain coordinates all loaded Sub-Brains. It is not the place for every detail; it is the global map, operating manual, and agent entry point.

## Role In The System
- Owns: global navigation, cross-Brain relationships, shared conventions, and agent startup rules.
- Does not own: detailed topic knowledge that belongs inside a specific Sub-Brain.
- Connects: every Sub-Brain node and any cross-Brain relationship worth preserving.
- Entry point: agents should start here before reading or editing any Sub-Brain.

## Agent Start Here
1. Read this Big Brain node.
2. Use the Global Navigation Index to choose the relevant Sub-Brain.
3. Read the selected Sub-Brain file completely.
4. Check \`log.md\` when present.
5. Read listed Core Nodes, Hubs, Sources, and Open Questions.
6. Only edit after you understand which Brain owns the work.

## Knowledge Layers

- Raw sources are immutable source-of-truth material. Agents may read and cite them, but should not rewrite them.
- Brain pages are the compiled knowledge layer. Agents may create and update them.
- Brain files are the anchor and map layer. They define conventions, workflows, navigation, and agent behavior.
- Hub pages are optional content maps when a Brain becomes large.
- Logs are chronological memory. They help agents understand recent changes.

## Global Navigation Index

### Big Brain
- [[Big Brain]] - global entry point, conventions, and cross-Brain navigation.

### Sub-Brains
${brainLines}

### Cross-Brain Map
- Add durable cross-Brain relationships here when they become important.
- A cross-Brain relationship should explain why two Brains inform each other.

## Workflows

### Route A Query
- Identify which Sub-Brain owns the question.
- Read that Sub-Brain file, then its hubs and sources.
- Use cross-Brain links only when the answer genuinely spans multiple Brains.

### Add A Brain
- Open the folder as a Brain.
- Confirm its Brain file exists.
- Fill Purpose, Role In The Big Brain, Navigation Index, Current Map, and Handoff Notes after the first review.
- Do not create \`_README.md\`, \`README.md\`, or per-folder index files automatically.

### Ingest
- Ingest sources inside the owning Sub-Brain.
- Update the owning Brain file if the new source changes the Brain role or navigation map.
- Add cross-Brain links only when they create durable navigation value.

### Lint
- Check whether every Sub-Brain has a useful Brain file, optional hubs, and current handoff notes.
- Find orphan clusters, missing Brain links, stale roles, and unexplained cross-Brain edges.

## Graph Rules

- Markdown wiki links are the real knowledge structure. Tags are secondary grouping hints.
- A link should be explainable in one sentence.
- Cross-Brain links are valuable when they expose a real relationship between Sub-Brains.
- Each Sub-Brain node is the center node of its own cluster.
- Brain anchor edges in the graph contain every Markdown file in that Sub-Brain; content links still carry semantic meaning.
- Folder names are organization hints; durable navigation belongs in Brain files, hub pages, and concrete content pages.

## Writing Rules
- Preserve raw sources.
- Keep durable claims source-backed or clearly marked as synthesis.
- Update affected Brain files when structure, role, ownership, or cross-Brain relationships change.
- Do not invent facts. Add Open Questions when uncertain.

## Agent Handoff Notes
- Start from the Big Brain node.
- Then choose the owning Sub-Brain file.
- Keep handoff notes short, operational, and updated when important context changes.
`;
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
      .map((candidate) => {
        const homeFileId = homeFileIdForNode(corpus, candidate);
        const homeFile = corpus.files.find((file) => file.id === homeFileId);
        const vaultName =
          corpus.files.find((file) => file.vaultId === candidate.vaultId)
            ?.moduleTitle ?? candidate.title.replace(/\s+Brain$/i, "");
        const path = (
          homeFile?.path ?? `${vaultName}/${brainFileNameForWiki(vaultName)}`
        ).replace(/\.md$/i, "");
        return {
          nodeId: candidate.id,
          title: vaultName,
          path,
          homeFileId,
        };
      });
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
      <div
        className={`min-h-0 flex-1 overflow-auto px-4 py-3 ${BIG_BRAIN_MARKDOWN_CLASS}`}
      >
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
