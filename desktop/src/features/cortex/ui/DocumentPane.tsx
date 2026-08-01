import { AlertCircle } from "lucide-react";
import { type MouseEvent, useEffect, useMemo, useState } from "react";

import { Markdown } from "@/shared/ui/markdown";
import type { DocMeta } from "../ipc/types";
import { vaultClient } from "../ipc/vaultClient";
import { DOC_SCHEME, stripWikilinks, wikilinkTargets } from "../lib/wikilink";

export type DocumentPaneProps = {
  docId: number;
  content: string | null;
  onOpen: (docId: number) => void;
};

/**
 * One document, read-only. Phase 3 replaces the body with CodeMirror; the
 * breadcrumb, wikilink handling, and loading contract stay as they are.
 */
export function DocumentPane({ docId, content, onOpen }: DocumentPaneProps) {
  const [meta, setMeta] = useState<DocMeta | null>(null);
  const [resolved, setResolved] = useState<ReadonlyMap<string, number>>(
    new Map(),
  );

  useEffect(() => {
    let disposed = false;
    setMeta(null);
    void vaultClient
      .docMeta(docId)
      .then((next) => {
        if (!disposed) setMeta(next);
      })
      .catch(() => {});
    return () => {
      disposed = true;
    };
  }, [docId]);

  const targets = useMemo(
    () => (content ? wikilinkTargets(content) : []),
    [content],
  );

  useEffect(() => {
    let disposed = false;
    if (targets.length === 0) {
      setResolved(new Map());
      return;
    }
    void Promise.all(
      targets.map(
        async (target) =>
          [target, await vaultClient.resolveLink(docId, target)] as const,
      ),
    )
      .then((pairs) => {
        if (disposed) return;
        const map = new Map<string, number>();
        for (const [target, id] of pairs) {
          if (id !== null) map.set(target, id);
        }
        setResolved(map);
      })
      .catch(() => {});
    return () => {
      disposed = true;
    };
  }, [docId, targets]);

  const rendered = useMemo(
    () => (content ? stripWikilinks(content, resolved) : ""),
    [content, resolved],
  );

  if (!content) {
    return <div className="p-6 text-muted-foreground text-sm">Loading…</div>;
  }

  // Delegated, not an interactive container: the rendered anchors keep their
  // own focus and Enter behaviour, and Enter on an anchor fires a click that
  // bubbles here. Capturing avoids the a11y rule's onClick-on-a-div shape.
  const interceptDocumentLinks = (event: MouseEvent<HTMLElement>) => {
    const anchor = (event.target as HTMLElement).closest("a");
    const href = anchor?.getAttribute("href");
    if (!href?.startsWith(DOC_SCHEME)) return;
    event.preventDefault();
    const next = Number(href.slice(DOC_SCHEME.length));
    if (Number.isFinite(next)) onOpen(next);
  };

  return (
    <article
      className="h-full overflow-auto px-8 py-6"
      onClickCapture={interceptDocumentLinks}
    >
      {meta ? (
        <header className="mb-4">
          <p className="text-2xs text-muted-foreground">
            {meta.breadcrumb.join(" › ")}
          </p>
          <h1 className="mt-1 font-semibold text-xl">{meta.title}</h1>
          {meta.parseError ? (
            <p className="mt-2 flex items-center gap-1.5 text-destructive text-xs">
              <AlertCircle aria-hidden className="size-3.5" />
              {meta.parseError}
            </p>
          ) : null}
        </header>
      ) : null}
      <Markdown content={rendered} />
    </article>
  );
}
