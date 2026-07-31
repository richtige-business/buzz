import { Crosshair, ExternalLink, Pencil, X } from "lucide-react";
import type { ReactNode } from "react";

import type { Node } from "@/features/brain/engine";
import { Button } from "@/shared/ui/button";
import { Markdown } from "@/shared/ui/markdown";

// Keep the historical import surface until the legacy Brain route is removed
// in Task 6. New Big Brain shell code consumes this source-faithful document.
export {
  BigBrainDocument,
  type BigBrainDocumentMode,
  type BigBrainDocumentProps,
} from "@/features/brain/port/BigBrainDocument";

const WIKI_LINK = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g;

export type CortexWikiLink = {
  label: string;
  target: string;
  nodeId: string | null;
};

function canonicalLinkValue(value: string): string {
  return value
    .trim()
    .replace(/\.md$/i, "")
    .replaceAll("\\", "/")
    .toLocaleLowerCase();
}

function resolveWikiTarget(
  target: string,
  nodes: readonly Node[],
): string | null {
  const canonical = canonicalLinkValue(target);
  const targetBasename = canonical.split("/").pop();
  const match = nodes.find((node) => {
    const id = canonicalLinkValue(node.id);
    const basename = id.split("/").pop();
    return (
      id === canonical ||
      basename === canonical ||
      basename === targetBasename ||
      node.title.toLocaleLowerCase() === canonical
    );
  });
  return match?.id ?? null;
}

export function extractWikiLinks(
  body: string,
  nodes: readonly Node[],
): CortexWikiLink[] {
  const links: CortexWikiLink[] = [];
  const seen = new Set<string>();
  for (const match of body.matchAll(WIKI_LINK)) {
    const target = match[1]?.trim();
    if (!target) continue;
    const label = match[2]?.trim() || target;
    const key = `${canonicalLinkValue(target)}:${label}`;
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({
      label,
      target,
      nodeId: resolveWikiTarget(target, nodes),
    });
  }
  return links;
}

function safeMarkdownBody(body: string): string {
  return body.replace(
    WIKI_LINK,
    (_match, target: string, alias: string | undefined) =>
      `**${alias?.trim() || target.trim()}**`,
  );
}

export function BrainDocumentPanel({
  node,
  nodes,
  editable,
  onClose,
  onEdit,
  onFocus,
  focusLabel = "Focus in graph",
  onWikiLinkSelect,
  renderMarkdown = (content) => (
    <Markdown content={content} interactive={false} />
  ),
}: {
  node: Node;
  nodes: readonly Node[];
  editable: boolean;
  onClose?: () => void;
  onEdit?: () => void;
  onFocus?: () => void;
  focusLabel?: string;
  onWikiLinkSelect: (nodeId: string) => void;
  renderMarkdown?: (content: string) => ReactNode;
}) {
  const wikiLinks = extractWikiLinks(node.body, nodes);

  return (
    <section className="flex h-full min-h-0 flex-col bg-background text-foreground">
      <header className="flex items-start gap-3 border-border border-b px-5 py-4">
        <div className="min-w-0 flex-1">
          <p className="truncate text-muted-foreground text-xs">{node.id}.md</p>
          <h2 className="mt-0.5 truncate font-semibold text-xl">
            {node.title}
          </h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {node.facets.flatMap((facet) =>
              facet.values.map((value) => (
                <span
                  key={`${facet.type}:${value.canonical}`}
                  className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground text-xs"
                >
                  {facet.type}: {value.raw}
                </span>
              )),
            )}
          </div>
        </div>
        {onClose && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Close document"
            onClick={onClose}
          >
            <X />
          </Button>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        {renderMarkdown(safeMarkdownBody(node.body || "_Empty document._"))}

        {wikiLinks.length > 0 && (
          <div className="mt-8 border-border border-t pt-4">
            <h3 className="font-medium text-sm">Linked documents</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {wikiLinks.map((link) => (
                <Button
                  key={`${link.target}:${link.label}`}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!link.nodeId}
                  title={
                    link.nodeId
                      ? `Go to ${link.target}`
                      : `Unresolved link: ${link.target}`
                  }
                  onClick={() => link.nodeId && onWikiLinkSelect(link.nodeId)}
                >
                  <ExternalLink />
                  {link.label}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>

      {(onEdit || onFocus) && (
        <footer className="flex items-center justify-end gap-2 border-border border-t px-4 py-3">
          {onFocus && (
            <Button type="button" variant="outline" size="sm" onClick={onFocus}>
              <Crosshair />
              {focusLabel}
            </Button>
          )}
          {onEdit && (
            <Button
              type="button"
              size="sm"
              disabled={!editable}
              title={
                editable
                  ? "Edit the source document"
                  : "Relay documents are read-only"
              }
              onClick={onEdit}
            >
              <Pencil />
              Edit
            </Button>
          )}
        </footer>
      )}
    </section>
  );
}
