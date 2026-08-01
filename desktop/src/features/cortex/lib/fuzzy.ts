export type RankableEntry = {
  id: number;
  title: string;
  /** Brain or sub-brain title — searched alongside the document title. */
  context: string;
};

/** Position of the subsequence match, or -1. Lower is a better match. */
function subsequenceScore(haystack: string, needle: string): number {
  let at = 0;
  let first = -1;
  for (const char of needle) {
    const found = haystack.indexOf(char, at);
    if (found === -1) return -1;
    if (first === -1) first = found;
    at = found + 1;
  }
  return first;
}

/**
 * Rank by title, falling back to the containing brain. Deliberately simple:
 * at a few hundred documents this runs in well under a frame.
 */
export function rankByTitle<T extends RankableEntry>(
  query: string,
  entries: readonly T[],
): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...entries];

  const scored: { entry: T; score: number }[] = [];
  for (const entry of entries) {
    const title = entry.title.toLowerCase();
    const context = entry.context.toLowerCase();
    const titleScore = subsequenceScore(title, needle);
    const contextScore = subsequenceScore(context, needle);
    if (titleScore === -1 && contextScore === -1) continue;
    // A title hit always beats a context hit; earlier hits beat later ones.
    const score = titleScore !== -1 ? titleScore : 1000 + contextScore;
    scored.push({ entry, score });
  }
  scored.sort((a, b) => a.score - b.score);
  return scored.map((s) => s.entry);
}
