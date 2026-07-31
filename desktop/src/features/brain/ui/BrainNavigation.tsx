import { Brain, FileText } from "lucide-react";

import type { CortexModule } from "@/features/brain/lib/cortexModule";
import { cn } from "@/shared/lib/cn";

const FIRST_HEADING = /^#\s+(.+)$/m;

export function cortexDocumentId(path: string): string {
  return path.replace(/\.md$/i, "");
}

export function cortexDocumentTitle(path: string, content: string): string {
  const heading = FIRST_HEADING.exec(content)?.[1]?.trim();
  if (heading) return heading;
  const basename = cortexDocumentId(path).split("/").pop();
  return basename || path;
}

type BrainNavigationProps = {
  modules: readonly CortexModule[];
  mountedIds: ReadonlySet<string>;
  activeModuleId?: string | null;
  selectedDocumentId: string | null;
  onDocumentSelect: (documentId: string) => void;
  onModuleSelect: (moduleId: string) => void;
  onMountToggle: (moduleId: string) => void;
};

type ModuleBranchProps = BrainNavigationProps & {
  module: CortexModule;
  childrenByParent: ReadonlyMap<string, readonly CortexModule[]>;
  depth: number;
};

function ModuleBranch({
  module,
  modules,
  mountedIds,
  activeModuleId,
  selectedDocumentId,
  onDocumentSelect,
  onModuleSelect,
  onMountToggle,
  childrenByParent,
  depth,
}: ModuleBranchProps) {
  const modulesById = new Map(modules.map((item) => [item.id, item]));
  const explicitlyMounted = mountedIds.has(module.id);
  let ancestorId = module.parentId;
  let inheritedMount = false;
  const visited = new Set<string>();
  while (ancestorId && !visited.has(ancestorId)) {
    if (mountedIds.has(ancestorId)) {
      inheritedMount = true;
      break;
    }
    visited.add(ancestorId);
    ancestorId = modulesById.get(ancestorId)?.parentId ?? null;
  }
  const mounted = explicitlyMounted || inheritedMount;
  const children = childrenByParent.get(module.id) ?? [];

  return (
    <li data-depth={depth}>
      <div
        className={cn(
          "group flex items-center gap-1 rounded-lg px-1.5 py-1",
          activeModuleId === module.id
            ? "bg-accent text-accent-foreground"
            : "text-foreground hover:bg-muted/70",
        )}
        style={{ paddingLeft: `${0.375 + depth * 0.75}rem` }}
      >
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
          onClick={() => onModuleSelect(module.id)}
          title={module.title}
          disabled={!mounted}
        >
          <Brain className="size-4 shrink-0 text-primary" />
          <span className="truncate font-medium">{module.title}</span>
        </button>
        <input
          type="checkbox"
          className="size-4 shrink-0 accent-primary"
          checked={mounted}
          disabled={inheritedMount && !explicitlyMounted}
          onChange={() => onMountToggle(module.id)}
          aria-label={
            inheritedMount && !explicitlyMounted
              ? `${module.title} is mounted with its parent`
              : `${mounted ? "Unmount" : "Mount"} ${module.title}`
          }
          title={
            inheritedMount && !explicitlyMounted
              ? "Mounted with parent Brain"
              : mounted
                ? "Remove from composition"
                : "Add to composition"
          }
        />
      </div>

      <ul>
        {module.files.map((file) => {
          const documentId = cortexDocumentId(file.path);
          const selected = selectedDocumentId === documentId;
          return (
            <li key={`${module.id}:${file.path}`}>
              <button
                type="button"
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg py-1.5 pr-2 text-left text-sm focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring",
                  selected
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-45",
                )}
                style={{ paddingLeft: `${1.875 + depth * 0.75}rem` }}
                aria-current={selected ? "page" : undefined}
                disabled={!mounted}
                onClick={() => onDocumentSelect(documentId)}
                title={
                  mounted ? file.path : `Mount this Brain to open ${file.path}`
                }
              >
                <FileText className="size-3.5 shrink-0" />
                <span className="truncate">
                  {cortexDocumentTitle(file.path, file.content)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {children.length > 0 && (
        <ul>
          {children.map((child) => (
            <ModuleBranch
              key={child.id}
              module={child}
              modules={modules}
              mountedIds={mountedIds}
              activeModuleId={activeModuleId}
              selectedDocumentId={selectedDocumentId}
              onDocumentSelect={onDocumentSelect}
              onModuleSelect={onModuleSelect}
              onMountToggle={onMountToggle}
              childrenByParent={childrenByParent}
              depth={depth + 1}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function BrainNavigation(props: BrainNavigationProps) {
  const modulesById = new Set(props.modules.map((module) => module.id));
  const childrenByParent = new Map<string, CortexModule[]>();
  const roots: CortexModule[] = [];

  for (const module of props.modules) {
    if (module.parentId && modulesById.has(module.parentId)) {
      const children = childrenByParent.get(module.parentId) ?? [];
      children.push(module);
      childrenByParent.set(module.parentId, children);
    } else {
      roots.push(module);
    }
  }

  return (
    <nav aria-label="Cortex Brains" className="min-h-0 overflow-y-auto p-2">
      <ul className="space-y-1">
        {roots.map((module) => (
          <ModuleBranch
            key={module.id}
            {...props}
            module={module}
            childrenByParent={childrenByParent}
            depth={0}
          />
        ))}
      </ul>
    </nav>
  );
}
