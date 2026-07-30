/**
 * Vault extraction: turn on-disk Cortex markdown into faceted graph nodes.
 *
 * The Cortex vault uses frontmatter + `[[wikilinks]]`, not the facet-graph
 * authoring vocabulary. This is the "vault extraction" seam — it derives the
 * fixed facets (`topic`/`entity`/`time`/`source`) deterministically from
 * frontmatter, tags, links and dates, so every derived edge carries its reason.
 * Semantic (embedding) extraction is a later increment.
 */

import { parse as parseYaml } from "yaml";

import { normalise } from "./normalise.ts";
import type { Facet, FacetType, Node, NodeKind, Value } from "./types.ts";

/** One markdown file from the vault (matches the Rust `read_cortex` output). */
export interface CortexFile {
  path: string;
  content: string;
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;
const WIKILINK = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g;
const FIRST_HEADING = /^#\s+(.+)$/m;

/** Map the vault's top-level folder to a node kind. Everything else is knowledge. */
function kindFromPath(path: string): NodeKind {
  if (path.startsWith("agents/")) return "agent";
  if (path.startsWith("memory/")) return "memory";
  if (path.startsWith("connections/")) return "connector";
  if (path.startsWith("capabilities/")) return "capability";
  return "knowledge";
}

/** Coerce a frontmatter scalar/list into a flat list of raw strings. */
function asList(raw: unknown): string[] {
  if (raw === undefined || raw === null) return [];
  if (Array.isArray(raw)) return raw.flatMap(asList);
  return [String(raw)];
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

function wikilinkTargets(body: string): string[] {
  const out: string[] = [];
  for (const match of body.matchAll(WIKILINK)) {
    const target = match[1]?.trim();
    if (target) out.push(target);
  }
  return out;
}

export function cortexToFacetNodes(files: readonly CortexFile[]): Node[] {
  const nodes: Node[] = [];

  for (const file of files) {
    const match = FRONTMATTER.exec(file.content);
    if (!match) continue; // no frontmatter → not a curated node

    let front: Record<string, unknown>;
    try {
      const parsed = parseYaml(match[1] ?? "");
      if (
        parsed === null ||
        typeof parsed !== "object" ||
        Array.isArray(parsed)
      )
        continue;
      front = parsed as Record<string, unknown>;
    } catch {
      continue; // malformed frontmatter → skip, never throw
    }

    const body = (match[2] ?? "").trim();
    const id = file.path.replace(/\.md$/i, "");
    const basename = id.split("/").pop() ?? id;
    const title = FIRST_HEADING.exec(body)?.[1]?.trim() || basename;

    const facets = [
      facet("topic", asList(front["tags"])),
      facet("entity", [basename, ...wikilinkTargets(body)]),
      facet("time", [
        ...asList(front["created"]),
        ...asList(front["last_updated"]),
      ]),
      facet("source", [
        ...asList(front["raw_source"]),
        ...asList(front["sources"]),
      ]),
    ].filter((f): f is Facet => f !== null);

    nodes.push({ id, kind: kindFromPath(file.path), title, body, facets });
  }

  return nodes;
}
