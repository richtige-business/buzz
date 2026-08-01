import { useEffect, useState } from "react";

import type { Backlink, DocMeta } from "../ipc/types";
import { vaultClient } from "../ipc/vaultClient";

export type ContextPanelProps = {
  docId: number | null;
  onOpen: (docId: number) => void;
};

/** Backlinks and outline. Each is one index lookup — never a scan. */
export function ContextPanel({ docId, onOpen }: ContextPanelProps) {
  const [links, setLinks] = useState<Backlink[]>([]);
  const [meta, setMeta] = useState<DocMeta | null>(null);

  useEffect(() => {
    let disposed = false;
    if (docId === null) {
      setLinks([]);
      setMeta(null);
      return;
    }
    void Promise.all([vaultClient.backlinks(docId), vaultClient.docMeta(docId)])
      .then(([nextLinks, nextMeta]) => {
        if (disposed) return;
        setLinks(nextLinks);
        setMeta(nextMeta);
      })
      .catch(() => {});
    return () => {
      disposed = true;
    };
  }, [docId]);

  if (docId === null) {
    return (
      <p className="p-3 text-muted-foreground text-xs">No document open.</p>
    );
  }

  return (
    <div className="flex h-full flex-col gap-4 overflow-auto p-3">
      <section>
        <h2 className="mb-1.5 font-medium text-2xs text-muted-foreground uppercase tracking-wide">
          Linked from
        </h2>
        {links.length === 0 ? (
          <p className="text-muted-foreground text-xs">
            Nothing links here yet.
          </p>
        ) : (
          <ul className="space-y-0.5">
            {links.map((link) => (
              <li key={`${link.docId}-${link.line}`}>
                <button
                  type="button"
                  className="w-full truncate rounded px-1 py-0.5 text-start text-xs hover:bg-accent/60"
                  onClick={() => onOpen(link.docId)}
                >
                  {link.alias ?? link.title}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-1.5 font-medium text-2xs text-muted-foreground uppercase tracking-wide">
          Outline
        </h2>
        {!meta || meta.headings.length === 0 ? (
          <p className="text-muted-foreground text-xs">No headings.</p>
        ) : (
          <ul className="space-y-0.5">
            {meta.headings.map((heading) => (
              <li
                key={`${heading.line}-${heading.text}`}
                style={{
                  paddingInlineStart: `${(heading.level - 1) * 0.6}rem`,
                }}
                className="truncate text-muted-foreground text-xs"
              >
                {heading.text}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
