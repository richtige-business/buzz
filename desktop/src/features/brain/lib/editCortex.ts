import { invokeTauri } from "@/shared/api/tauri";
import type { BigBrainFile } from "@/features/brain/port/bigBrainProjection";

/** Read one vault file's raw content (frontmatter + body) for editing. */
export function readCortexFile(path: string, relPath: string): Promise<string> {
  return invokeTauri<string>("read_cortex_file", { path, relPath });
}

/** Write one vault file back to disk. The filesystem watch then reloads the graph. */
export function writeCortex(
  path: string,
  relPath: string,
  content: string,
): Promise<void> {
  return invokeTauri<void>("write_cortex", { path, relPath, content });
}

export type CortexFileWriter = (
  path: string,
  relPath: string,
  content: string,
) => Promise<void>;

export type CortexMutationInvoker = <T>(
  command: string,
  args: Record<string, unknown>,
) => Promise<T>;

const invokeCortexMutation: CortexMutationInvoker = (command, args) =>
  invokeTauri(command, args);

export type CortexSubBrainResult = {
  folderPath: string;
  anchorPath: string;
};

/** Create one top-level Buzz Brain module in the local Cortex. */
export function createCortexBrain(
  path: string,
  name: string,
  invoke: CortexMutationInvoker = invokeCortexMutation,
): Promise<CortexSubBrainResult> {
  return invoke("create_cortex_brain", { path, name });
}

export function createCortexMarkdown(
  path: string,
  parentPath: string,
  title: string,
  invoke: CortexMutationInvoker = invokeCortexMutation,
): Promise<string> {
  return invoke("create_cortex_markdown", { path, parentPath, title });
}

export function createCortexFolder(
  path: string,
  parentPath: string,
  name: string,
  invoke: CortexMutationInvoker = invokeCortexMutation,
): Promise<string> {
  return invoke("create_cortex_folder", { path, parentPath, name });
}

export function createCortexSubBrain(
  path: string,
  parentPath: string,
  name: string,
  invoke: CortexMutationInvoker = invokeCortexMutation,
): Promise<CortexSubBrainResult> {
  return invoke("create_cortex_sub_brain", { path, parentPath, name });
}

export function trashCortexFolder(
  path: string,
  folderPath: string,
  invoke: CortexMutationInvoker = invokeCortexMutation,
): Promise<string> {
  return invoke("trash_cortex_folder", { path, folderPath });
}

/** Local projected files map directly back to their vault-relative source path. */
export function isEditableBigBrainFile(file: BigBrainFile): boolean {
  return file.source === "local" && !file.path.startsWith("relay/");
}

/**
 * Persist a projected Big Brain file through Buzz's path-safe Tauri command.
 * Corpus state is intentionally not mutated here: the existing recursive Cortex
 * watcher reloads the source and publishes the durable disk snapshot.
 */
export function saveBigBrainFile(
  vaultPath: string,
  file: BigBrainFile,
  content: string,
  writer: CortexFileWriter = writeCortex,
): Promise<void> {
  if (!isEditableBigBrainFile(file)) {
    return Promise.reject(new Error("This Brain document is read-only."));
  }
  return writer(vaultPath, file.path, content);
}

/** A node id maps 1:1 to a vault file (id + ".md"). Relay-sourced nodes live
 * under `relay/` and are not on-disk editable yet. */
export function isEditableNode(nodeId: string): boolean {
  return !nodeId.startsWith("relay/") && !nodeId.startsWith("hub:");
}
