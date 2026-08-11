/**
 * Index extraction: turn `cortex_graph_nodes` rows into faceted graph nodes.
 *
 * Companion to `cortexToFacetNodes.ts`'s vault extraction. That module rebuilds
 * the graph by re-reading every file's body through `read_cortex`; this one
 * projects the same shape straight out of the vault's SQLite index (`doc`,
 * `tag`, `link`) — identities, tags and resolved links only, never bodies.
 * Both extractions must land on the same facets for the same document, so
 * this reuses `normalise()` rather than forking its semantics.
 */

import { normalise } from "@/features/brain/engine/normalise";
import type {
  Facet,
  FacetType,
  Node,
  NodeKind,
  Value,
} from "@/features/brain/engine/types";

/** One resolved outbound wikilink, as returned by `cortex_graph_nodes`. */
export interface GraphLinkRow {
  toDoc: number;
  toRelPath: string;
  toTitle: string;
}

/** One document's identity, tags and resolved outbound links. */
export interface GraphNodeRow {
  docId: number;
  relPath: string;
  title: string;
  tags: string[];
  links: GraphLinkRow[];
}

/** Map the vault's top-level folder to a node kind. Everything else is knowledge. */
function kindFromPath(relPath: string): NodeKind {
  if (relPath.startsWith("agents/")) return "agent";
  if (relPath.startsWith("memory/")) return "memory";
  if (relPath.startsWith("connections/")) return "connector";
  if (relPath.startsWith("capabilities/")) return "capability";
  return "knowledge";
}

/** Node ids are the vault-relative path with the `.md` suffix stripped. */
function idFromRelPath(relPath: string): string {
  return relPath.replace(/\.md$/i, "");
}

function basename(id: string): string {
  return id.split("/").pop() ?? id;
}

/** Build a facet from raw values, normalising and de-duplicating by canonical form. */
function facet(type: FacetType, raws: readonly string[]): Facet | null {
  const seen = new Set<string>();
  const values: Value[] = [];
  for (const raw of raws) {
    const canonical = normalise(type, raw);
    if (canonical === "" || seen.has(canonical)) continue;
    seen.add(canonical);
    values.push({ raw, canonical });
  }
  return values.length > 0 ? { type, values } : null;
}

/**
 * Project `cortex_graph_nodes` rows into facet-graph nodes: one node per doc,
 * its tags become a `topic` facet, its own name plus each resolved link's
 * target name become an `entity` facet. No body ever reaches this function.
 */
export function vaultToFacetNodes(rows: readonly GraphNodeRow[]): Node[] {
  return rows.map((row) => {
    const id = idFromRelPath(row.relPath);
    const entityRaws = [
      basename(id),
      ...row.links.map((link) => basename(idFromRelPath(link.toRelPath))),
    ];

    const facets = [
      facet("topic", row.tags),
      facet("entity", entityRaws),
    ].filter((f): f is Facet => f !== null);

    return {
      id,
      kind: kindFromPath(row.relPath),
      title: row.title,
      body: "",
      facets,
    };
  });
}
