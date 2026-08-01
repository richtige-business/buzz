import type * as React from "react";
import {
  Globe,
  PenLine,
  Settings2,
  Terminal as TerminalIcon,
  X,
} from "lucide-react";

import { useAppNavigation } from "@/app/navigation/useAppNavigation";
import { cn } from "@/shared/lib/cn";
import { useOptionalWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";

/**
 * The window's action row: the surfaces a conversation can open beside itself,
 * plus Settings.
 *
 * Shared deliberately. The window frame exists twice — fixture-driven in the
 * personal agent chat and real in a Buzz channel — and a design change to it
 * has to be made once, not twice.
 */
const WINDOW_APPS = [
  { id: "browser", label: "Browser", icon: Globe },
  { id: "studio", label: "Studio", icon: PenLine },
  { id: "terminal", label: "Terminal", icon: TerminalIcon },
] as const;

export function WorkspaceWindowActions({ onClose }: { onClose?: () => void }) {
  const shell = useOptionalWorkspaceShell();
  const { goSettings } = useAppNavigation();

  if (!shell) {
    return null;
  }

  return (
    <div
      className="flex shrink-0 items-center gap-1.5"
      data-testid="workspace-window-actions"
    >
      {WINDOW_APPS.map((entry) => (
        <WorkspaceWindowAction
          icon={entry.icon}
          isActive={shell.activeApp === entry.id}
          key={entry.id}
          label={entry.label}
          onSelect={() =>
            shell.setActiveApp(shell.activeApp === entry.id ? null : entry.id)
          }
        />
      ))}
      <WorkspaceWindowAction
        icon={Settings2}
        isActive={false}
        label="Settings"
        onSelect={() => void goSettings()}
      />
      {onClose ? (
        <WorkspaceWindowAction
          icon={X}
          isActive={false}
          label="Close"
          onSelect={onClose}
        />
      ) : null}
    </div>
  );
}

export function WorkspaceWindowAction({
  icon: Icon,
  isActive,
  label,
  onSelect,
}: {
  icon: React.ComponentType<{ className?: string }>;
  isActive: boolean;
  label: string;
  onSelect: () => void;
}) {
  return (
    <button
      aria-label={label}
      aria-pressed={isActive}
      className={cn(
        "grid size-7 place-items-center rounded-lg border transition-colors",
        isActive
          ? "border-primary/40 bg-primary/10 text-primary"
          : "border-border text-muted-foreground hover:text-foreground",
      )}
      data-testid={`terminal-open-${label.toLowerCase()}`}
      onClick={onSelect}
      type="button"
    >
      <Icon className="size-3.5" />
    </button>
  );
}
