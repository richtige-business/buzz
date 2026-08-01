import { ChevronDown, Search } from "lucide-react";
import * as React from "react";

import { Button } from "@/shared/ui/button";

export type ProjectsSortOption = {
  value: string;
  label: string;
};

export type ProjectsHeaderBarProps = {
  onCreateProject: () => void;
  onSearchChange?: (query: string) => void;
  onSortChange: (value: string) => void;
  sort: string;
  sortOptions: ProjectsSortOption[];
};

/**
 * Projects list header: title on the left, search / sort / create on the right.
 *
 * Search expands in place instead of occupying a permanent field — the list is
 * the subject of this screen, not the toolbar.
 */
export function ProjectsHeaderBar({
  onCreateProject,
  onSearchChange,
  onSortChange,
  sort,
  sortOptions,
}: ProjectsHeaderBarProps) {
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (searchOpen) {
      inputRef.current?.focus();
    }
  }, [searchOpen]);

  const activeSortLabel =
    sortOptions.find((option) => option.value === sort)?.label ??
    sortOptions[0]?.label ??
    "";

  return (
    <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
      <h1 className="font-display text-4xl text-foreground tracking-tight">
        Projects
      </h1>

      <div className="flex items-center gap-2">
        {searchOpen ? (
          <input
            aria-label="Search projects"
            className="h-9 w-56 rounded-full border border-border/60 bg-transparent px-4 text-foreground text-sm outline-none placeholder:text-muted-foreground focus:ring-1 focus:ring-ring"
            onBlur={() => {
              if (!query) {
                setSearchOpen(false);
              }
            }}
            onChange={(event) => {
              setQuery(event.target.value);
              onSearchChange?.(event.target.value);
            }}
            placeholder="Search projects"
            ref={inputRef}
            type="search"
            value={query}
          />
        ) : (
          <Button
            aria-label="Search projects"
            className="size-9 rounded-full text-muted-foreground hover:text-foreground"
            onClick={() => setSearchOpen(true)}
            size="icon"
            type="button"
            variant="ghost"
          >
            <Search className="size-4" />
          </Button>
        )}

        <label className="relative flex items-center">
          <span className="sr-only">Sort projects</span>
          <span className="pointer-events-none absolute left-4 flex items-center gap-1 text-muted-foreground text-sm">
            Sort by
            <span className="text-foreground">{activeSortLabel}</span>
            <ChevronDown className="size-3" />
          </span>
          <select
            className="h-9 rounded-full bg-transparent pr-3 pl-4 text-sm text-transparent outline-none hover:bg-muted/40 focus:ring-1 focus:ring-ring"
            onChange={(event) => onSortChange(event.target.value)}
            style={{ width: `${activeSortLabel.length * 0.55 + 7}rem` }}
            value={sort}
          >
            {sortOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <Button
          className="h-9 rounded-full px-5 text-sm"
          onClick={onCreateProject}
          type="button"
        >
          New project
        </Button>
      </div>
    </header>
  );
}
