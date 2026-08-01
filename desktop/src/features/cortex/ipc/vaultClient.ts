import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { listen as tauriListen } from "@tauri-apps/api/event";

import type {
  Backlink,
  CortexDelta,
  DocId,
  DocMeta,
  FolderId,
  TreeEntry,
  VaultStatus,
} from "./types";

const DELTA_EVENT = "cortex://delta";

type Invoke = (
  command: string,
  args?: Record<string, unknown>,
) => Promise<unknown>;
type Listen = (
  event: string,
  handler: (message: { payload: unknown }) => void,
) => Promise<() => void>;

export type VaultClient = {
  openVault(path: string, ignores: string[]): Promise<VaultStatus>;
  closeVault(): Promise<void>;
  tree(folderId: FolderId | null): Promise<TreeEntry[]>;
  docMeta(docId: DocId): Promise<DocMeta>;
  docContent(docId: DocId): Promise<string>;
  backlinks(docId: DocId): Promise<Backlink[]>;
  resolveLink(fromDoc: DocId, target: string): Promise<DocId | null>;
  onDelta(handler: (delta: CortexDelta) => void): Promise<() => void>;
};

/**
 * Rust speaks snake_case; the UI speaks camelCase. Converting here means no
 * component ever sees a serde field name.
 */
function toTreeEntry(raw: Record<string, unknown>): TreeEntry {
  return {
    id: raw.id as number,
    kind: raw.kind as TreeEntry["kind"],
    title: raw.title as string,
    childCount: raw.child_count as number,
    hasError: Boolean(raw.has_error),
  };
}

function toDocMeta(raw: Record<string, unknown>): DocMeta {
  return {
    id: raw.id as number,
    title: raw.title as string,
    breadcrumb: raw.breadcrumb as string[],
    headings: raw.headings as DocMeta["headings"],
    tags: raw.tags as string[],
    parseError: (raw.parse_error as string | null) ?? null,
  };
}

function toBacklink(raw: Record<string, unknown>): Backlink {
  return {
    docId: raw.doc_id as number,
    title: raw.title as string,
    line: raw.line as number,
    alias: (raw.alias as string | null) ?? null,
  };
}

function toDelta(raw: Record<string, unknown>): CortexDelta {
  return {
    changedDocs: (raw.changed_docs as number[]) ?? [],
    removedDocs: (raw.removed_docs as number[]) ?? [],
    indexing: Boolean(raw.indexing),
    watching: Boolean(raw.watching),
  };
}

/** Injectable factory — tests pass stubs, production passes Tauri. */
export function createVaultClient(invoke: Invoke, listen: Listen): VaultClient {
  return {
    async openVault(path, ignores) {
      const raw = (await invoke("cortex_open_vault", {
        path,
        ignores,
      })) as Record<string, unknown>;
      return {
        docCount: raw.doc_count as number,
        indexing: Boolean(raw.indexing),
        rebuilt: Boolean(raw.rebuilt),
      };
    },
    async closeVault() {
      await invoke("cortex_close_vault");
    },
    async tree(folderId) {
      const rows = (await invoke("cortex_tree", { folderId })) as Record<
        string,
        unknown
      >[];
      return rows.map(toTreeEntry);
    },
    async docMeta(docId) {
      return toDocMeta(
        (await invoke("cortex_doc_meta", { docId })) as Record<string, unknown>,
      );
    },
    async docContent(docId) {
      return (await invoke("cortex_doc_content", { docId })) as string;
    },
    async backlinks(docId) {
      const rows = (await invoke("cortex_backlinks", { docId })) as Record<
        string,
        unknown
      >[];
      return rows.map(toBacklink);
    },
    async resolveLink(fromDoc, target) {
      return (await invoke("cortex_resolve_link", {
        fromDoc,
        target,
      })) as DocId | null;
    },
    async onDelta(handler) {
      return listen(DELTA_EVENT, (message) =>
        handler(toDelta(message.payload as Record<string, unknown>)),
      );
    },
  };
}

/** The production client. */
export const vaultClient: VaultClient = createVaultClient(
  tauriInvoke as Invoke,
  tauriListen as unknown as Listen,
);
