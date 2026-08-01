import type { DocId } from "../ipc/types";

/**
 * Document bodies live here and nowhere else. The hard cap is what keeps the
 * heap flat regardless of how long a session runs.
 */
export type DocCache = {
  entries: ReadonlyMap<DocId, string>;
  /** Least recently used first. */
  order: readonly DocId[];
  limit: number;
};

export function createDocCache(limit = 32): DocCache {
  return { entries: new Map(), order: [], limit };
}

export function putDoc(
  cache: DocCache,
  docId: DocId,
  content: string,
): DocCache {
  const entries = new Map(cache.entries);
  entries.set(docId, content);
  const order = [...cache.order.filter((id) => id !== docId), docId];
  while (order.length > cache.limit) {
    const evicted = order.shift();
    if (evicted !== undefined) entries.delete(evicted);
  }
  return { ...cache, entries, order };
}

/** Read and mark as recently used. Returns the cache so the caller can store it. */
export function getDoc(
  cache: DocCache,
  docId: DocId,
): { content: string | null; cache: DocCache } {
  const content = cache.entries.get(docId);
  if (content === undefined) return { content: null, cache };
  const order = [...cache.order.filter((id) => id !== docId), docId];
  return { content, cache: { ...cache, order } };
}

export function dropDocs(cache: DocCache, docIds: readonly DocId[]): DocCache {
  if (docIds.length === 0) return cache;
  const drop = new Set(docIds);
  if (![...drop].some((id) => cache.entries.has(id))) return cache;
  const entries = new Map(cache.entries);
  for (const id of drop) entries.delete(id);
  return {
    ...cache,
    entries,
    order: cache.order.filter((id) => !drop.has(id)),
  };
}
