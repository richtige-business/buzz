import * as React from "react";

/**
 * Standing context a project carries: what the agents are told, what they can
 * read, and what runs on a schedule.
 *
 * Stored locally, per project. This is step A of two: the surface becomes real
 * and operable now, and the storage moves to the relay once the event shape
 * for it exists. Nothing here is wired to an agent yet — writing a value and
 * having an agent act on it are separate problems, and only the first is
 * solved. The types are the ones the relay version will need, so the move is a
 * change of backing store rather than a rewrite.
 */

export type ProjectContextSource =
  | "device"
  | "folder"
  | "text"
  | "github"
  | "canva"
  | "drive";

export type ProjectContextItem = {
  id: string;
  label: string;
  source: ProjectContextSource;
  addedAt: number;
  /** Pasted text, or a note about the file. Absent for plain references. */
  body?: string;
  /** Byte size, when the item came from a real file. */
  size?: number;
};

export type ScheduledApproval = "manual" | "automatic" | "skip";

export type ProjectScheduledTask = {
  id: string;
  name: string;
  prompt: string;
  approval: ScheduledApproval;
  model: string;
  createdAt: number;
};

/**
 * A task briefed from the composer.
 *
 * Recorded, not answered. No model is connected to a project yet, and
 * inventing a reply would be the worst thing this screen could do — so the
 * brief is kept and shown, and the absence of an answer stays visible.
 */
export type ProjectTask = {
  id: string;
  prompt: string;
  createdAt: number;
};

export type ProjectWorkspaceState = {
  instructions: string;
  context: readonly ProjectContextItem[];
  scheduled: readonly ProjectScheduledTask[];
  tasks: readonly ProjectTask[];
};

const EMPTY: ProjectWorkspaceState = {
  instructions: "",
  context: [],
  scheduled: [],
  tasks: [],
};

const storageKey = (projectId: string) => `buzz.project.workspace.${projectId}`;

function read(projectId: string): ProjectWorkspaceState {
  try {
    const raw = globalThis.localStorage?.getItem(storageKey(projectId));
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<ProjectWorkspaceState>;
    return {
      instructions:
        typeof parsed.instructions === "string" ? parsed.instructions : "",
      context: Array.isArray(parsed.context) ? parsed.context : [],
      scheduled: Array.isArray(parsed.scheduled) ? parsed.scheduled : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
    };
  } catch {
    // A malformed entry must not take the screen down with it.
    return EMPTY;
  }
}

function write(projectId: string, state: ProjectWorkspaceState) {
  try {
    globalThis.localStorage?.setItem(
      storageKey(projectId),
      JSON.stringify(state),
    );
  } catch {
    // Persistence is best-effort; the in-memory value still works this session.
  }
}

export function useProjectWorkspace(projectId: string) {
  const [state, setState] = React.useState<ProjectWorkspaceState>(() =>
    read(projectId),
  );

  // Re-read when the project changes, otherwise one project shows another's
  // instructions until something else forces a render.
  React.useEffect(() => setState(read(projectId)), [projectId]);

  const update = React.useCallback(
    (next: ProjectWorkspaceState) => {
      setState(next);
      write(projectId, next);
    },
    [projectId],
  );

  const setInstructions = React.useCallback(
    (instructions: string) => update({ ...state, instructions }),
    [state, update],
  );

  const addContext = React.useCallback(
    (item: Omit<ProjectContextItem, "id" | "addedAt">) =>
      update({
        ...state,
        context: [
          ...state.context,
          { ...item, id: crypto.randomUUID(), addedAt: Date.now() },
        ],
      }),
    [state, update],
  );

  const removeContext = React.useCallback(
    (id: string) =>
      update({
        ...state,
        context: state.context.filter((item) => item.id !== id),
      }),
    [state, update],
  );

  const addScheduled = React.useCallback(
    (task: Omit<ProjectScheduledTask, "id" | "createdAt">) =>
      update({
        ...state,
        scheduled: [
          ...state.scheduled,
          { ...task, id: crypto.randomUUID(), createdAt: Date.now() },
        ],
      }),
    [state, update],
  );

  const removeScheduled = React.useCallback(
    (id: string) =>
      update({
        ...state,
        scheduled: state.scheduled.filter((task) => task.id !== id),
      }),
    [state, update],
  );

  const addTask = React.useCallback(
    (prompt: string) =>
      update({
        ...state,
        tasks: [
          { createdAt: Date.now(), id: crypto.randomUUID(), prompt },
          ...state.tasks,
        ],
      }),
    [state, update],
  );

  const removeTask = React.useCallback(
    (id: string) =>
      update({ ...state, tasks: state.tasks.filter((task) => task.id !== id) }),
    [state, update],
  );

  return {
    ...state,
    addTask,
    removeTask,
    addContext,
    addScheduled,
    removeContext,
    removeScheduled,
    setInstructions,
  };
}
