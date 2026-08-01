import * as React from "react";

import type { ProjectContextSource } from "@/features/projects/useProjectWorkspace";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";

const COPY: Record<
  Exclude<ProjectContextSource, "device" | "folder">,
  { title: string; description: string; label: string; placeholder: string }
> = {
  canva: {
    title: "Add a Canva design",
    description: "Name the design this project should reference.",
    label: "Design",
    placeholder: "Brand deck",
  },
  drive: {
    title: "Add a Drive document",
    description: "Name the document this project should reference.",
    label: "Document",
    placeholder: "Q3 planning",
  },
  github: {
    title: "Add a GitHub reference",
    description: "Which repository or path should this project reference?",
    label: "Repository or path",
    placeholder: "owner/repo · src/api",
  },
  text: {
    title: "Add text content",
    description: "Paste text this project should keep as context.",
    label: "Name",
    placeholder: "Interview notes",
  },
};

export type ProjectContextDialogProps = {
  source: Exclude<ProjectContextSource, "device" | "folder"> | null;
  onOpenChange: (open: boolean) => void;
  onSave: (input: { label: string; body?: string }) => void;
};

/**
 * Naming dialog for context that does not come from a file.
 *
 * This replaces a `window.prompt` call, which is the bug it exists to fix:
 * WKWebView — the engine behind the desktop app — ignores prompt() entirely,
 * so every menu entry looked wired and did nothing at all. A dialog also lets
 * text content carry a body rather than only a name.
 */
export function ProjectContextDialog({
  source,
  onOpenChange,
  onSave,
}: ProjectContextDialogProps) {
  const [label, setLabel] = React.useState("");
  const [body, setBody] = React.useState("");

  React.useEffect(() => {
    if (source) {
      setLabel("");
      setBody("");
    }
  }, [source]);

  if (!source) return null;
  const copy = COPY[source];

  return (
    <Dialog onOpenChange={onOpenChange} open>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label
              className="font-medium text-foreground text-sm"
              htmlFor="project-context-label"
            >
              {copy.label}
            </label>
            <Input
              autoFocus
              id="project-context-label"
              onChange={(event) => setLabel(event.target.value)}
              placeholder={copy.placeholder}
              value={label}
            />
          </div>

          {source === "text" ? (
            <Textarea
              aria-label="Text content"
              className="min-h-40 resize-none"
              onChange={(event) => setBody(event.target.value)}
              placeholder="Paste the text here."
              value={body}
            />
          ) : null}
        </div>

        <DialogFooter>
          <Button
            onClick={() => onOpenChange(false)}
            type="button"
            variant="outline"
          >
            Cancel
          </Button>
          <Button
            disabled={!label.trim()}
            onClick={() => {
              onSave({ body: body.trim() || undefined, label: label.trim() });
              onOpenChange(false);
            }}
            type="button"
          >
            Add to context
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
