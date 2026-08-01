import { useMemo, useState } from "react";

import { Dialog, DialogContent } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { rankByTitle } from "../lib/fuzzy";

export type CortexCommand = {
  id: number;
  title: string;
  /** Grouping label shown on the right — "View", "Panes". */
  context: string;
  run: () => void;
};

export type CommandPaletteProps = {
  open: boolean;
  commands: readonly CortexCommand[];
  onClose: () => void;
};

/** Cmd+P. Same ranker as the quick switcher, actions instead of documents. */
export function CommandPalette({
  open,
  commands,
  onClose,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const results = useMemo(
    () => rankByTitle(query, commands),
    [query, commands],
  );

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-w-lg p-0">
        <Input
          autoFocus
          value={query}
          placeholder="Run a command…"
          onChange={(event) => setQuery(event.target.value)}
          className="border-0 border-border border-b"
        />
        <ul className="max-h-80 overflow-auto p-1">
          {results.map((command) => (
            <li key={command.id}>
              <button
                type="button"
                className="flex w-full items-baseline gap-2 rounded px-2 py-1.5 text-start hover:bg-accent/60"
                onClick={() => {
                  command.run();
                  onClose();
                }}
              >
                <span className="truncate text-sm">{command.title}</span>
                <span className="ms-auto shrink-0 text-2xs text-muted-foreground">
                  {command.context}
                </span>
              </button>
            </li>
          ))}
          {results.length === 0 ? (
            <li className="px-2 py-3 text-muted-foreground text-xs">
              No command matches.
            </li>
          ) : null}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
