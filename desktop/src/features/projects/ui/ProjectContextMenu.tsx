import { FileUp, FolderUp, GitBranch, Plus, Type } from "lucide-react";
import type * as React from "react";

import type { ProjectContextSource } from "@/features/projects/useProjectWorkspace";
import { Button } from "@/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";

export type ProjectContextMenuProps = {
  onPick: (source: ProjectContextSource) => void;
};

/**
 * The Context "+" menu, taken from the reference: upload, paste text, or pull
 * from a connected service.
 *
 * The reference lists GitHub, Canva and Drive with submenus for picking a
 * specific document. Those submenus need an authenticated connector to have
 * anything to list, and we have none — so the entries open the same "name it
 * yourself" path as the others rather than a submenu arrow that expands into
 * nothing. An affordance that promises a picker and delivers an empty flyout
 * is worse than one that is honest about the step it takes.
 */
const ITEMS: ReadonlyArray<{
  source: ProjectContextSource;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { source: "device", label: "Upload from device", icon: FileUp },
  // A folder is its own entry because one input element cannot offer both:
  // webkitdirectory switches the OS picker into folder mode outright, so a
  // single control would silently take one and refuse the other.
  { source: "folder", label: "Upload folder", icon: FolderUp },
  { source: "text", label: "Add text content", icon: Type },
  { source: "github", label: "GitHub", icon: GitBranch },
];

export function ProjectContextMenu({ onPick }: ProjectContextMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label="Add context"
          className="size-7 rounded-full text-muted-foreground hover:text-foreground"
          size="icon"
          type="button"
          variant="ghost"
        >
          <Plus className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {ITEMS.map((item) => (
          <DropdownMenuItem
            key={item.source}
            onSelect={() => onPick(item.source)}
          >
            <item.icon className="size-4" />
            {item.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
