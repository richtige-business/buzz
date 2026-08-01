import { ChevronDown, Hand, PlayCircle, ShieldAlert } from "lucide-react";
import * as React from "react";

import type { ScheduledApproval } from "@/features/projects/useProjectWorkspace";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";

const APPROVALS: ReadonlyArray<{
  value: ScheduledApproval;
  label: string;
  icon: typeof Hand;
}> = [
  { value: "manual", label: "Manually approve", icon: Hand },
  { value: "automatic", label: "Automatically approve", icon: PlayCircle },
  { value: "skip", label: "Skip all approvals", icon: ShieldAlert },
];

const MODELS = ["Default model", "Opus 4.8", "Sonnet 4.6", "Haiku 4.5"];

export type ProjectScheduledTaskDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (task: {
    name: string;
    prompt: string;
    approval: ScheduledApproval;
    model: string;
  }) => void;
};

/**
 * Scheduled task composer, taken from the reference dialog: a name, the
 * instruction to run, an approval mode and a model.
 *
 * Approval is the field that matters and the reason it is on this dialog
 * rather than buried in settings — "skip all approvals" is the difference
 * between an assistant that asks and one that acts while you sleep, and that
 * belongs next to the task it applies to.
 */
export function ProjectScheduledTaskDialog({
  open,
  onOpenChange,
  onSave,
}: ProjectScheduledTaskDialogProps) {
  const [name, setName] = React.useState("");
  const [prompt, setPrompt] = React.useState("");
  const [approval, setApproval] = React.useState<ScheduledApproval>("manual");
  const [model, setModel] = React.useState(MODELS[0]);

  React.useEffect(() => {
    if (open) {
      setName("");
      setPrompt("");
      setApproval("manual");
      setModel(MODELS[0]);
    }
  }, [open]);

  const activeApproval =
    APPROVALS.find((item) => item.value === approval) ?? APPROVALS[0];
  const ApprovalIcon = activeApproval.icon;

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Create scheduled task</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label
              className="font-medium text-foreground text-sm"
              htmlFor="scheduled-task-name"
            >
              Name <span className="text-destructive">*</span>
            </label>
            <Input
              id="scheduled-task-name"
              onChange={(event) => setName(event.target.value)}
              placeholder="Daily briefing"
              value={name}
            />
          </div>

          <Textarea
            aria-label="What the task should do"
            className="min-h-32 resize-none"
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="Check my calendar for today's meetings and summarize my unread messages. Highlight anything urgent."
            value={prompt}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  className="gap-1.5"
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  <ApprovalIcon className="size-4" />
                  {activeApproval.value === "manual"
                    ? "Manual"
                    : activeApproval.label}
                  <ChevronDown className="size-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {APPROVALS.map((item) => (
                  <DropdownMenuItem
                    key={item.value}
                    onSelect={() => setApproval(item.value)}
                  >
                    <item.icon className="size-4" />
                    {item.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  className="gap-1.5"
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  {model}
                  <ChevronDown className="size-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {MODELS.map((entry) => (
                  <DropdownMenuItem
                    key={entry}
                    onSelect={() => setModel(entry)}
                  >
                    {entry}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <DialogFooter>
          <Button
            onClick={() => onOpenChange(false)}
            type="button"
            variant="outline"
          >
            Cancel
          </Button>
          {/* Name is the only required field, so it is the only thing that can
              block saving — matching the asterisk the reference puts on it. */}
          <Button
            disabled={!name.trim()}
            onClick={() => {
              onSave({ approval, model, name: name.trim(), prompt });
              onOpenChange(false);
            }}
            type="button"
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
