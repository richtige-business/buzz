import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { listen as tauriListen } from "@tauri-apps/api/event";

import type { GraphLinkRow, GraphNodeRow } from "../lib/vaultToFacetNodes";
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
  /**
   * The full ancestor `FolderId` chain of a document's own folder, outermost
   * first, ending with the document's immediate parent — every id the
   * sidebar must expand to reveal the document. See
   * `resolveGraphNodeVaultPath.ts` for the one caller.
   */
  docAncestors(docId: DocId): Promise<FolderId[]>;
  docContent(docId: DocId): Promise<string>;
  backlinks(docId: DocId): Promise<Backlink[]>;
  resolveLink(fromDoc: DocId, target: string): Promise<DocId | null>;
  /** Every document's identity, tags and resolved outbound links — never a body. */
  graphNodes(): Promise<GraphNodeRow[]>;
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

function toGraphLink(raw: Record<string, unknown>): GraphLinkRow {
  return {
    toDoc: raw.to_doc as number,
    toRelPath: raw.to_rel_path as string,
    toTitle: raw.to_title as string,
  };
}

function toGraphNode(raw: Record<string, unknown>): GraphNodeRow {
  return {
    docId: raw.id as number,
    relPath: raw.rel_path as string,
    title: raw.title as string,
    tags: raw.tags as string[],
    links: (raw.links as Record<string, unknown>[]).map(toGraphLink),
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
    async docAncestors(docId) {
      return (await invoke("cortex_doc_ancestors", { docId })) as FolderId[];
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
    async graphNodes() {
      const rows = (await invoke("cortex_graph_nodes")) as Record<
        string,
        unknown
      >[];
      return rows.map(toGraphNode);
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
