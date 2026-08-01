/** Mirrors the serde structs in src-tauri/src/cortex_vault. */

export type DocId = number;
export type FolderId = number;

export type TreeEntryKind = "brain" | "sub_brain" | "folder" | "document";

export type TreeEntry = {
  id: number;
  kind: TreeEntryKind;
  /** Resolved display title. Never a path. */
  title: string;
  /** Folders: visible children. Documents: 0. */
  childCount: number;
  hasError: boolean;
};

export type Heading = {
  level: number;
  text: string;
  /** One-based line in the source. */
  line: number;
};

export type DocMeta = {
  id: DocId;
  title: string;
  /** Ancestor folder titles, root excluded. Never path fragments. */
  breadcrumb: string[];
  headings: Heading[];
  tags: string[];
  parseError: string | null;
};

export type Backlink = {
  docId: DocId;
  title: string;
  line: number;
  alias: string | null;
};

export type CortexDelta = {
  changedDocs: DocId[];
  removedDocs: DocId[];
  /** A background scan is still running. */
  indexing: boolean;
  /** False means the filesystem watch is dead — the UI shows "not live". */
  watching: boolean;
};

export type VaultStatus = {
  docCount: number;
  indexing: boolean;
  rebuilt: boolean;
};
