/**
 * Facet value normalisation. Vendored from deins facet-graph (2026-07-28).
 *
 * Two values match iff their canonical forms are equal, so without this the graph
 * fragments into near-duplicate values that never match.
 */

import type { FacetType } from "./types.ts";

export interface NormaliseOptions {
  /** Slug → canonical slug. Applied last, so it maps slugs and never raw prose. */
  aliases?: Readonly<Record<string, string>>;
}

const HONORIFICS = new Set([
  "dr",
  "prof",
  "mr",
  "mrs",
  "ms",
  "mx",
  "sir",
  "dame",
  "herr",
  "frau",
]);

const ISO_DATE_PREFIX = /^(\d{4}-\d{2}-\d{2})/;

function slugify(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function stripHonorifics(slug: string): string {
  const parts = slug.split("-");
  let start = 0;
  // Names may carry several ("prof-dr-x"). Never strip everything — a lone
  // honorific-looking token is more likely a real value than a title.
  // `?? ""` rather than a non-null assertion: the bound already guarantees a
  // token, and the empty string is never an honorific, so the fallback cannot
  // change the outcome.
  while (start < parts.length - 1 && HONORIFICS.has(parts[start] ?? ""))
    start += 1;
  return parts.slice(start).join("-");
}

/**
 * Dates are canonicalised to ISO-8601 so that "24 July 2026" and "2026-07-24" match.
 * An unparseable value is slugified rather than dropped: losing it would silently
 * remove an edge the author intended.
 */
function normaliseTime(raw: string): string {
  const trimmed = raw.trim();

  // Destructured rather than asserted: the capture group is not optional, so
  // a match always carries it, but that is not something the type system can
  // see from the pattern.
  const [, isoDate] = ISO_DATE_PREFIX.exec(trimmed) ?? [];
  if (isoDate) return isoDate;

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    // Local components: the input carried no timezone, so treating it as UTC
    // would shift dates across the midnight boundary.
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, "0");
    const d = String(parsed.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  return slugify(trimmed);
}

export function normalise(
  type: FacetType,
  raw: string,
  options: NormaliseOptions = {},
): string {
  const canonical =
    type === "time"
      ? normaliseTime(raw)
      : type === "people"
        ? stripHonorifics(slugify(raw))
        : slugify(raw);

  return options.aliases?.[canonical] ?? canonical;
}
