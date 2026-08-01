import {
  ChevronDown,
  FilePlus2,
  Hand,
  Info,
  MessageSquare,
  Mic,
  Plus,
} from "lucide-react";
import * as React from "react";

import { Button } from "@/shared/ui/button";

export type ProjectTaskComposerProps = {
  /** Label of the currently selected model, e.g. "Opus 4.8". */
  modelLabel?: string;
  /** Effort or reasoning tier shown next to the model. */
  effortLabel?: string;
  onSubmit?: (value: string) => void;
  placeholder?: string;
};

/**
 * The project-scoped task composer. Anything typed here starts work with the
 * project's standing context already attached, which is why it sits above the
 * activity area rather than docked to the bottom of the window.
 */
export function ProjectTaskComposer({
  effortLabel = "High",
  modelLabel = "Opus 4.8",
  onSubmit,
  placeholder = "How can I help you today?",
}: ProjectTaskComposerProps) {
  const [value, setValue] = React.useState("");

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed) {
      return;
    }
    onSubmit?.(trimmed);
    setValue("");
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <div className="rounded-2xl border border-border/60 bg-card/40">
      <label className="sr-only" htmlFor="project-task-composer">
        {placeholder}
      </label>
      <textarea
        className="block w-full resize-none bg-transparent px-5 pt-5 pb-3 text-foreground text-sm outline-none placeholder:text-muted-foreground"
        id="project-task-composer"
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        rows={3}
        value={value}
      />

      <div className="flex items-center justify-between gap-2 px-3 pb-3">
        <div className="flex items-center gap-1">
          <Button
            aria-label="Add attachment"
            className="size-8 rounded-full text-muted-foreground hover:text-foreground"
            size="icon"
            type="button"
            variant="ghost"
          >
            <Plus className="size-4" />
          </Button>
          <div className="flex items-center gap-1 rounded-full bg-muted/60 py-1 pr-3 pl-2">
            <MessageSquare className="size-4 text-muted-foreground" />
            <span className="text-foreground text-xs">Cowork</span>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <Button
            className="h-8 gap-1 rounded-full px-3 text-muted-foreground text-xs hover:text-foreground"
            type="button"
            variant="ghost"
          >
            <span className="text-foreground">{modelLabel}</span>
            {effortLabel}
            <ChevronDown className="size-3" />
          </Button>
          <Button
            aria-label="Dictate"
            className="size-8 rounded-full text-muted-foreground hover:text-foreground"
            size="icon"
            type="button"
            variant="ghost"
          >
            <Mic className="size-4" />
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-between border-border/60 border-t px-3 py-2">
        <div className="flex items-center gap-1">
          <Button
            aria-label="Attach file from project"
            className="size-8 rounded-full text-muted-foreground hover:text-foreground"
            size="icon"
            type="button"
            variant="ghost"
          >
            <FilePlus2 className="size-4" />
          </Button>
          <Button
            aria-label="Pause automatic actions"
            className="size-8 rounded-full text-muted-foreground hover:text-foreground"
            size="icon"
            type="button"
            variant="ghost"
          >
            <Hand className="size-4" />
          </Button>
        </div>
        <Button
          aria-label="About this composer"
          className="size-8 rounded-full text-muted-foreground hover:text-foreground"
          size="icon"
          type="button"
          variant="ghost"
        >
          <Info className="size-4" />
        </Button>
      </div>
    </div>
  );
}
