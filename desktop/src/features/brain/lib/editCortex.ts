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
