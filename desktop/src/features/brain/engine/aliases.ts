/**
 * Slug → canonical slug. Vendored from deins facet-graph (2026-07-28).
 * Applied after normalisation (§5), so entries are slugs and never raw prose.
 *
 * A rename touches this one line rather than every file that mentions the value —
 * which is the whole reason authored values are slugs rather than display labels.
 */
export const ALIASES: Readonly<Record<string, string>> = {
  // people
  aqib: "aqib-amir",
  luc: "luc-robuste",
  karol: "karol-genczyk",

  // entities that were renamed
  lofte: "bonafide",
  partout: "bonafide",
  "la-chaine": "hmrl",

  // A value that names a node must spell it the way the node does, or the two never
  // merge and the picture shows the same thing twice.
  council: "the-council",
  canvas: "the-canvas",
  brain: "the-brain",
  lab: "the-lab",
};

/** Display labels for canonical slugs. Anything absent falls back to the slug. */
export const LABELS: Readonly<Record<string, string>> = {
  "aqib-amir": "Aqib Amir",
  "luc-robuste": "Luc Robuste",
  "karol-genczyk": "Karol Genczyk",
  bonafide: "bonafide",
  hmrl: "hmrl",
  deins: "deins",
  cortex: "Cortex",
  awp: "AWP",
};

export function label(canonical: string): string {
  return LABELS[canonical] ?? canonical;
}
