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
 * Carried by `WorkspaceSurfaceBars`, which every surface renders — that is what
 * keeps the switch in an identical position across dashboards, agent chats and
 * Buzz conversations. Mount it exactly once per surface: Buzz's own
 * `ChatHeader` used to carry a second copy, which rendered the switch twice in
 * every channel and DM.
 *
 * The one deliberate extra mount is `WorkspaceCanvas`, because Buzz's chat
 * header is not mounted in canvas mode and the canvas would otherwise have no
 * way back.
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
