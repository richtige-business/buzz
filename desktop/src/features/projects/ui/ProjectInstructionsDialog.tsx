import * as React from "react";

import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Textarea } from "@/shared/ui/textarea";

export type ProjectInstructionsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectName: string;
  value: string;
  onSave: (value: string) => void;
};

/**
 * Standing instructions for a project, taken from the reference dialog.
 *
 * The wording differs in one place on purpose: the reference says the
 * instructions work "alongside your profile instructions and the selected
 * style in a chat". We have neither profile instructions nor styles, so
 * promising they combine would describe a product that is not here.
 */
export function ProjectInstructionsDialog({
  open,
  onOpenChange,
  projectName,
  value,
  onSave,
}: ProjectInstructionsDialogProps) {
  const [draft, setDraft] = React.useState(value);

  // The dialog is mounted continuously, so the draft has to be re-seeded when
  // it opens — otherwise a cancelled edit reappears the next time.
  React.useEffect(() => {
    if (open) setDraft(value);
  }, [open, value]);

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Set project instructions</DialogTitle>
          <DialogDescription>
            Provide relevant instructions and information for work inside{" "}
            {projectName}. Agents in this project read them before every task.
          </DialogDescription>
        </DialogHeader>

        <Textarea
          aria-label="Project instructions"
          className="min-h-64 resize-none"
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Think step by step and show reasoning for complex problems. Use specific examples."
          value={draft}
        />

        <DialogFooter>
          <Button
            onClick={() => onOpenChange(false)}
            type="button"
            variant="outline"
          >
            Cancel
          </Button>
          <Button
            onClick={() => {
              onSave(draft);
              onOpenChange(false);
            }}
            type="button"
          >
            Save instructions
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
