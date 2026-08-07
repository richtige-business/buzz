import { FileText, Network, Orbit } from "lucide-react";
import type { ComponentType } from "react";

import { cn } from "@/shared/lib/cn";
import type { PaneView } from "../store/workspaceStore";

export type PaneViewSwitcherProps = {
  view: PaneView;
  onChange: (view: PaneView) => void;
};

const MODES: {
  value: PaneView;
  label: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  testId: string;
}[] = [
  {
    value: "document",
    label: "Document view",
    icon: FileText,
    testId: "cortex-view-document",
  },
  {
    value: "graph2d",
    label: "2D graph view",
    icon: Network,
    testId: "cortex-view-graph2d",
  },
  {
    value: "graph3d",
    label: "3D graph view",
    icon: Orbit,
    testId: "cortex-view-graph3d",
  },
];

/** Presentational pane-header control: switches a single pane between its view modes. */
export function PaneViewSwitcher({ view, onChange }: PaneViewSwitcherProps) {
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {MODES.map((mode) => {
        const Icon = mode.icon;
        const active = view === mode.value;
        return (
          <button
            key={mode.value}
            type="button"
            aria-label={mode.label}
            aria-pressed={active}
            data-testid={mode.testId}
            onClick={() => onChange(mode.value)}
            className={cn(
              "flex items-center justify-center rounded-md p-1 transition-colors",
              active
                ? "bg-accent text-accent-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon aria-hidden className="size-3.5" />
          </button>
        );
      })}
    </div>
  );
}
