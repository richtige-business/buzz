import { useMemo, useState } from "react";

import { Dialog, DialogContent } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { type RankableEntry, rankByTitle } from "../lib/fuzzy";

export type QuickSwitcherProps = {
  open: boolean;
  entries: readonly RankableEntry[];
  onPick: (docId: number) => void;
  onClose: () => void;
};

/** Cmd+O. Searches document titles and the brain each belongs to. */
export function QuickSwitcher({
  open,
  entries,
  onPick,
  onClose,
}: QuickSwitcherProps) {
  const [query, setQuery] = useState("");
  const results = useMemo(
    () => rankByTitle(query, entries).slice(0, 30),
    [query, entries],
  );

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-w-lg p-0">
        <Input
          autoFocus
          value={query}
          placeholder="Go to document…"
          onChange={(event) => setQuery(event.target.value)}
          className="border-0 border-border border-b"
        />
        <ul className="max-h-80 overflow-auto p-1">
          {results.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className="flex w-full items-baseline gap-2 rounded px-2 py-1.5 text-start hover:bg-accent/60"
                onClick={() => {
                  onPick(entry.id);
                  onClose();
                }}
              >
                <span className="truncate text-sm">{entry.title}</span>
                <span className="ms-auto shrink-0 text-2xs text-muted-foreground">
                  {entry.context}
                </span>
              </button>
            </li>
          ))}
          {results.length === 0 ? (
            <li className="px-2 py-3 text-muted-foreground text-xs">
              No match.
            </li>
          ) : null}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
