import type { CortexFile } from "@/features/brain/engine";

/** A stable identifier for a Cortex knowledge module. */
export type CortexModuleId = string;

/** A source-agnostic collection of Cortex documents. */
export type CortexModule = {
  id: CortexModuleId;
  title: string;
  parentId: CortexModuleId | null;
  source: "local" | "relay";
  visibility: "private" | "shared" | "public";
  files: CortexFile[];
};
