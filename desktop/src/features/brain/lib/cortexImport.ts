import type { CortexModule } from "./cortexModule.ts";
import { importCortex, type CortexVaultImportResult } from "./readCortex.ts";

/** Stable module identity for the user's imported local Cortex vault. */
export const PERSONAL_CORTEX_MODULE_ID = "personal-cortex";

/** Injectable native import boundary used by the personal-module adapter. */
export type CortexVaultImporter = (
  path: string,
) => Promise<CortexVaultImportResult>;

/**
 * Import an existing vault as the user's stable personal Cortex module.
 *
 * Files are passed through exactly as returned by the native bridge; the
 * adapter does not parse, rewrite, or copy Markdown content.
 */
export async function importPersonalCortex(
  path: string,
  importer: CortexVaultImporter = importCortex,
): Promise<CortexModule> {
  const result = await importer(path);
  return {
    id: PERSONAL_CORTEX_MODULE_ID,
    title: "Personal Cortex",
    parentId: null,
    source: "local",
    visibility: "private",
    files: result.files,
  };
}
