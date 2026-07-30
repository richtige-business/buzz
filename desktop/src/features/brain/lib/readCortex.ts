import { invokeTauri } from "@/shared/api/tauri";
import type { CortexFile } from "@/features/brain/engine";

/** Read every markdown file under the given Cortex vault path (local source). */
export function readCortex(path: string): Promise<CortexFile[]> {
  return invokeTauri<CortexFile[]>("read_cortex", { path });
}
