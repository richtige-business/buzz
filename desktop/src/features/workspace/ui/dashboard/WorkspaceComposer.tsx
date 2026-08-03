import * as React from "react";
import {
  ArrowUp,
  Blocks,
  Bot,
  FolderKanban,
  Plus,
  Sparkles,
} from "lucide-react";

import { cn } from "@/shared/lib/cn";

/**
 * The dashboard composer — deliberately compact and set well below the orb, as
 * in the reference, with the project / plugins / agent-team context row
 * underneath rather than inside the field.
 */
export function WorkspaceComposer({
  className,
  onSubmit,
  placeholder,
  testId = "workspace-composer-input",
  tools,
  value: controlledValue,
  onValueChange,
  wide = false,
}: {
  className?: string;
  onSubmit?: (
    value: string,
  ) => boolean | undefined | Promise<boolean | undefined>;
  placeholder: string;
  testId?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  tools: readonly {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[];
  /**
   * Matches the chat panel's expanded width. A single ternary, not an extra
   * class layered alongside `max-w-2xl`: Tailwind orders utilities by its own
   * scale, not by where they appear in the class string, so two `max-w-*`
   * classes on one element don't reliably let the later one win.
   */
  wide?: boolean;
}) {
  const [uncontrolledValue, setUncontrolledValue] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const value = controlledValue ?? uncontrolledValue;
  const setValue = React.useCallback(
    (next: string) => {
      if (controlledValue === undefined) {
        setUncontrolledValue(next);
      }
      onValueChange?.(next);
    },
    [controlledValue, onValueChange],
  );

  const submit = async () => {
    const trimmed = value.trim();
    if (!trimmed || isSubmitting) {
      return;
    }
    setIsSubmitting(true);
    try {
      const result = await onSubmit?.(trimmed);
      if (shouldClearComposer(result)) {
        setValue("");
      }
    } catch {
      // The caller owns the visible error state; retaining the draft makes a
      // failed channel/agent setup safely retryable.
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className={cn(
        "mx-auto w-full",
        wide ? "max-w-none" : "max-w-2xl",
        className,
      )}
    >
      <div className="overflow-hidden rounded-2xl border border-border bg-background shadow-lg">
        <textarea
          className="block h-12 w-full resize-none bg-transparent px-4 pt-3.5 text-xs text-foreground outline-hidden placeholder:text-muted-foreground"
          data-testid={testId}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void submit();
            }
          }}
          placeholder={placeholder}
          value={value}
        />
        <div className="flex items-center gap-2 px-2.5 pb-2.5 pt-0.5">
          <button
            aria-label="Add context"
            className="grid size-7 place-items-center rounded-full border border-border text-muted-foreground transition-colors hover:text-foreground"
            type="button"
          >
            <Plus className="size-3.5" />
          </button>
          <button
            className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-2xs text-muted-foreground transition-colors hover:text-foreground"
            type="button"
          >
            <Sparkles className="size-3" />
            Think
          </button>
          <button
            aria-label="Send"
            className="ml-auto grid size-7 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90"
            data-testid="workspace-composer-send"
            disabled={isSubmitting}
            onClick={() => void submit()}
            type="button"
          >
            <ArrowUp className="size-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-1 rounded-b-xl bg-accent/40 px-2 py-1.5">
        {tools.map((tool) => (
          <button
            className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-2xs text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            key={tool.label}
            type="button"
          >
            <tool.icon className="size-3" />
            {tool.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** `false` is the explicit keep-draft signal from an async controller. */
export function shouldClearComposer(result: boolean | undefined): boolean {
  return result !== false;
}

export const HOME_COMPOSER_TOOLS = [
  { label: "Choose project", icon: FolderKanban },
  { label: "Plugins", icon: Blocks },
  { label: "Agent team", icon: Bot },
] as const;
