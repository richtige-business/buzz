import { cn } from "@/shared/lib/cn";
import {
  type ConversationMode,
  useOptionalWorkspaceShell,
} from "@/features/workspace/model/WorkspaceShellContext";

const MODES: readonly { id: ConversationMode; label: string }[] = [
  { id: "chat", label: "Chat" },
  { id: "canvas", label: "Canvas" },
];

/**
 * Chat / Canvas switch.
 *
 * Deliberately local to a conversation header — never global chrome, and never
 * on the Home or Spaces dashboards. Every personal chat, DM, channel and
 * council has its own canvas.
 */
export function ConversationModeToggle() {
  const shell = useOptionalWorkspaceShell();
  if (!shell) {
    return null;
  }

  return (
    <div
      className="grid h-7 w-[152px] shrink-0 grid-cols-2 gap-0.5 rounded-lg bg-muted p-[3px]"
      data-testid="conversation-mode-toggle"
    >
      {MODES.map((mode) => {
        const isActive = shell.conversationMode === mode.id;
        return (
          <button
            aria-pressed={isActive}
            className={cn(
              "rounded-md text-2xs font-semibold transition-colors",
              isActive
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
            data-testid={`conversation-mode-${mode.id}`}
            key={mode.id}
            onClick={() => shell.setConversationMode(mode.id)}
            type="button"
          >
            {mode.label}
          </button>
        );
      })}
    </div>
  );
}
