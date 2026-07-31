import { Brain, FileText, Network } from "lucide-react";

import { Button } from "@/shared/ui/button";
import type { BrainViewMode } from "./brainViewState";

const OPTIONS = [
  { mode: "document", label: "Document", icon: FileText },
  { mode: "graph", label: "Graph", icon: Network },
  { mode: "brain", label: "Brain", icon: Brain },
] as const;

export function BrainViewSwitcher({
  mode,
  onChange,
}: {
  mode: BrainViewMode;
  onChange: (mode: BrainViewMode) => void;
}) {
  return (
    <fieldset className="flex items-center rounded-lg border border-border/70 bg-muted/40 p-0.5">
      <legend className="sr-only">Brain view</legend>
      {OPTIONS.map((option) => {
        const Icon = option.icon;
        const selected = option.mode === mode;
        return (
          <Button
            key={option.mode}
            type="button"
            variant="ghost"
            size="xs"
            className={
              selected
                ? "bg-background text-foreground shadow-xs hover:bg-background"
                : "text-muted-foreground"
            }
            aria-pressed={selected}
            onClick={() => onChange(option.mode)}
          >
            <Icon />
            {option.label}
          </Button>
        );
      })}
    </fieldset>
  );
}
