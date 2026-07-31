import { Search } from "lucide-react";
import { useMemo, useState } from "react";

import type { Node } from "@/features/brain/engine";
import { Input } from "@/shared/ui/input";

export type BrainSearchResult = {
  node: Node;
  score: number;
  snippet: string;
};

function plainSnippet(body: string, query: string): string {
  const plain = body
    .replace(/[`*_>#-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const index = plain.toLocaleLowerCase().indexOf(query);
  const start = Math.max(0, index - 42);
  const snippet = plain.slice(start, start + 112);
  return start > 0 ? `…${snippet}` : snippet;
}

export function searchBrainNodes(
  nodes: readonly Node[],
  rawQuery: string,
  limit = 12,
): BrainSearchResult[] {
  const query = rawQuery.trim().toLocaleLowerCase();
  if (!query) return [];

  return nodes
    .flatMap((node) => {
      const title = node.title.toLocaleLowerCase();
      const body = node.body.toLocaleLowerCase();
      const facetValues = node.facets.flatMap((facet) =>
        facet.values.flatMap((value) => [value.raw, value.canonical]),
      );
      let score = 0;
      if (title === query) score += 12;
      else if (title.includes(query)) score += 8;
      if (node.id.toLocaleLowerCase().includes(query)) score += 4;
      if (body.includes(query)) score += 2;
      if (
        facetValues.some((value) => value.toLocaleLowerCase().includes(query))
      )
        score += 3;
      return score > 0
        ? [{ node, score, snippet: plainSnippet(node.body, query) }]
        : [];
    })
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.node.title.localeCompare(right.node.title),
    )
    .slice(0, limit);
}

export function moveSearchSelection(
  current: number,
  count: number,
  key: "ArrowDown" | "ArrowUp",
): number {
  if (count === 0) return -1;
  if (key === "ArrowDown") return (current + 1 + count) % count;
  return (current - 1 + count) % count;
}

export function BrainSearch({
  nodes,
  query,
  onQueryChange,
  onSelect,
}: {
  nodes: readonly Node[];
  query: string;
  onQueryChange: (query: string) => void;
  onSelect: (nodeId: string) => void;
}) {
  const results = useMemo(() => searchBrainNodes(nodes, query), [nodes, query]);
  const [activeIndex, setActiveIndex] = useState(-1);

  return (
    <div className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute top-2.5 left-3 z-10 size-4 text-muted-foreground" />
      <Input
        type="search"
        className="h-9 pl-9"
        value={query}
        placeholder="Search Cortex…"
        aria-label="Search Cortex"
        aria-autocomplete="list"
        aria-controls="brain-search-results"
        aria-expanded={query.trim().length > 0}
        onChange={(event) => {
          setActiveIndex(-1);
          onQueryChange(event.target.value);
        }}
        onKeyDown={(event) => {
          const key = event.key;
          if (key === "ArrowDown" || key === "ArrowUp") {
            event.preventDefault();
            setActiveIndex((current) =>
              moveSearchSelection(current, results.length, key),
            );
          } else if (key === "Enter" && activeIndex >= 0) {
            const result = results[activeIndex];
            if (result) onSelect(result.node.id);
          } else if (key === "Escape") {
            onQueryChange("");
          }
        }}
      />
      {query.trim() && (
        <div
          id="brain-search-results"
          role="listbox"
          className="absolute top-11 z-30 max-h-80 w-full overflow-y-auto rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-lg"
        >
          {results.length === 0 ? (
            <p className="px-3 py-4 text-center text-muted-foreground text-sm">
              No matching Cortex documents
            </p>
          ) : (
            results.map((result, index) => (
              <button
                key={result.node.id}
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                className="block w-full rounded-lg px-3 py-2 text-left hover:bg-accent hover:text-accent-foreground aria-selected:bg-accent aria-selected:text-accent-foreground"
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => onSelect(result.node.id)}
              >
                <strong className="block truncate text-sm">
                  {result.node.title}
                </strong>
                <span className="block truncate text-muted-foreground text-xs">
                  {result.node.id}
                </span>
                {result.snippet && (
                  <span className="mt-1 block line-clamp-2 text-muted-foreground text-xs">
                    {result.snippet}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
