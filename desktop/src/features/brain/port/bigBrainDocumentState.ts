import type { BigBrainFile } from "./bigBrainProjection.ts";

export const BIG_BRAIN_AUTOSAVE_MS = 800;

export type BigBrainDocumentConflict = {
  baselineContent: string;
  diskContent: string;
  draftContent: string;
};

export type BigBrainDocumentFileState = {
  fileId: string;
  baselineContent: string;
  diskContent: string;
  draftContent: string;
  dirty: boolean;
  conflict: BigBrainDocumentConflict | null;
};

export type BigBrainDocumentState = {
  files: Record<string, BigBrainDocumentFileState>;
};

type DocumentSource = Pick<BigBrainFile, "id" | "path" | "content">;

export type BigBrainDocumentPersistence = {
  read: (vaultPath: string, path: string) => Promise<string>;
  write: (vaultPath: string, path: string, content: string) => Promise<void>;
};

export type BigBrainDocumentPersistenceResult =
  | { status: "saved"; savedContent: string }
  | { status: "conflict"; diskContent: string };

function initialFileState(
  fileId: string,
  content: string,
): BigBrainDocumentFileState {
  return {
    fileId,
    baselineContent: content,
    diskContent: content,
    draftContent: content,
    dirty: false,
    conflict: null,
  };
}

export function createBigBrainDocumentState(
  files: readonly DocumentSource[],
): BigBrainDocumentState {
  return {
    files: Object.fromEntries(
      files.map((file) => [file.id, initialFileState(file.id, file.content)]),
    ),
  };
}

function reconcileFile(
  current: BigBrainDocumentFileState,
  diskContent: string,
): BigBrainDocumentFileState {
  if (diskContent === current.diskContent) return current;
  if (diskContent === current.draftContent) {
    return initialFileState(current.fileId, diskContent);
  }
  if (!current.dirty || current.draftContent === current.baselineContent) {
    return initialFileState(current.fileId, diskContent);
  }
  if (diskContent === current.baselineContent) {
    return { ...current, diskContent, conflict: null };
  }
  return {
    ...current,
    diskContent,
    conflict: {
      baselineContent: current.baselineContent,
      diskContent,
      draftContent: current.draftContent,
    },
  };
}

/** Merge watcher snapshots without replacing unsaved drafts. */
export function reconcileBigBrainDocuments(
  state: BigBrainDocumentState,
  files: readonly DocumentSource[],
): BigBrainDocumentState {
  let changed = false;
  const nextFiles: Record<string, BigBrainDocumentFileState> = {};
  for (const file of files) {
    const current = state.files[file.id];
    const next = current
      ? reconcileFile(current, file.content)
      : initialFileState(file.id, file.content);
    nextFiles[file.id] = next;
    if (next !== current) changed = true;
  }
  if (Object.keys(state.files).length !== files.length) changed = true;
  return changed ? { files: nextFiles } : state;
}

export function editBigBrainDocument(
  state: BigBrainDocumentState,
  fileId: string,
  draftContent: string,
): BigBrainDocumentState {
  const current = state.files[fileId];
  if (!current || current.draftContent === draftContent) return state;
  const dirty = draftContent !== current.baselineContent;
  const conflict = current.conflict
    ? { ...current.conflict, draftContent }
    : null;
  return {
    files: {
      ...state.files,
      [fileId]: { ...current, draftContent, dirty, conflict },
    },
  };
}

export function recordBigBrainDocumentConflict(
  state: BigBrainDocumentState,
  fileId: string,
  diskContent: string,
): BigBrainDocumentState {
  const current = state.files[fileId];
  if (!current) return state;
  const next = reconcileFile(current, diskContent);
  if (next === current) return state;
  return { files: { ...state.files, [fileId]: next } };
}

export function resolveBigBrainDocumentConflict(
  state: BigBrainDocumentState,
  fileId: string,
  strategy: "disk" | "overwrite",
): BigBrainDocumentState {
  const current = state.files[fileId];
  if (!current?.conflict) return state;
  const next =
    strategy === "disk"
      ? initialFileState(current.fileId, current.diskContent)
      : { ...current, conflict: null };
  return { files: { ...state.files, [fileId]: next } };
}

export function replaceBigBrainDocumentWithDisk(
  state: BigBrainDocumentState,
  fileId: string,
  diskContent: string,
): BigBrainDocumentState {
  if (!state.files[fileId]) return state;
  return {
    files: {
      ...state.files,
      [fileId]: initialFileState(fileId, diskContent),
    },
  };
}

/** Record the exact draft that reached disk while retaining any newer typing. */
export function acknowledgeBigBrainDocumentSave(
  state: BigBrainDocumentState,
  fileId: string,
  savedContent: string,
): BigBrainDocumentState {
  const current = state.files[fileId];
  if (!current) return state;
  return {
    files: {
      ...state.files,
      [fileId]: {
        fileId,
        baselineContent: savedContent,
        diskContent: savedContent,
        draftContent: current.draftContent,
        dirty: current.draftContent !== savedContent,
        conflict: null,
      },
    },
  };
}

/** Compare baseline, current disk and draft before every normal save. */
export async function persistBigBrainDocument(
  state: BigBrainDocumentFileState,
  vaultPath: string,
  file: Pick<BigBrainFile, "path">,
  overwrite: boolean,
  persistence: BigBrainDocumentPersistence,
): Promise<BigBrainDocumentPersistenceResult> {
  if (!overwrite) {
    const diskContent = await persistence.read(vaultPath, file.path);
    if (
      diskContent !== state.baselineContent &&
      diskContent !== state.draftContent
    ) {
      return { status: "conflict", diskContent };
    }
    if (diskContent === state.draftContent) {
      return { status: "saved", savedContent: state.draftContent };
    }
  }
  await persistence.write(vaultPath, file.path, state.draftContent);
  return { status: "saved", savedContent: state.draftContent };
}

export function scheduleBigBrainAutosave(
  callback: () => void,
  schedule: (callback: () => void, delay: number) => number = window.setTimeout,
  cancel: (timer: number) => void = window.clearTimeout,
): () => void {
  const timer = schedule(callback, BIG_BRAIN_AUTOSAVE_MS);
  return () => cancel(timer);
}
