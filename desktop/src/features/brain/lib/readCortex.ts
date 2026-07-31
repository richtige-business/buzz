import { invokeTauri } from "@/shared/api/tauri";
import type { CortexFile } from "@/features/brain/engine";

/** Structured result returned by the native Cortex vault import boundary. */
export type CortexVaultImportResult = {
  sourcePath: string;
  fileCount: number;
  files: CortexFile[];
};

/** Read every markdown file under the given Cortex vault path (local source). */
export function readCortex(path: string): Promise<CortexFile[]> {
  return invokeTauri<CortexFile[]>("read_cortex", { path });
}

/** Validate and import an existing Cortex vault without rewriting its files. */
export function importCortex(path: string): Promise<CortexVaultImportResult> {
  return invokeTauri<CortexVaultImportResult>("import_cortex", { path });
}

/** Read brain-bearing notes from the relay (kind 30023), mapped to CortexFiles. */
export function readRelayBrain(): Promise<CortexFile[]> {
  return invokeTauri<CortexFile[]>("read_relay_brain", {});
}
