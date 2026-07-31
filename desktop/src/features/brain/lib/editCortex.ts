import { invokeTauri } from "@/shared/api/tauri";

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

/** A node id maps 1:1 to a vault file (id + ".md"). Relay-sourced nodes live
 * under `relay/` and are not on-disk editable yet. */
export function isEditableNode(nodeId: string): boolean {
  return !nodeId.startsWith("relay/") && !nodeId.startsWith("hub:");
}
