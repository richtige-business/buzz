/**
 * Wikilinks are not markdown. Rewrite them into ordinary links before the
 * shared markdown renderer sees the document, so no renderer change is needed.
 */

const WIKI_LINK = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g;

/** In-app link scheme. `DocumentPane` intercepts clicks on these. */
export const DOC_SCHEME = "cortex://doc/";

function splitFences(markdown: string): { text: string; fenced: boolean }[] {
  const parts: { text: string; fenced: boolean }[] = [];
  let fenced = false;
  let buffer: string[] = [];
  for (const line of markdown.split("\n")) {
    if (line.trimStart().startsWith("```")) {
      parts.push({ text: buffer.join("\n"), fenced });
      buffer = [line];
      fenced = !fenced;
      continue;
    }
    buffer.push(line);
  }
  parts.push({ text: buffer.join("\n"), fenced });
  return parts;
}

/** Every distinct link target in a document, in order of first appearance. */
export function wikilinkTargets(markdown: string): string[] {
  const seen: string[] = [];
  for (const part of splitFences(markdown)) {
    if (part.fenced) continue;
    for (const match of part.text.matchAll(WIKI_LINK)) {
      const target = match[1].trim();
      if (!seen.includes(target)) seen.push(target);
    }
  }
  return seen;
}

/**
 * Rewrite wikilinks: resolved targets become `cortex://doc/<id>` links,
 * unresolved ones become inline code so they read as dimmed, unclickable text.
 */
export function stripWikilinks(
  markdown: string,
  resolved: ReadonlyMap<string, number>,
): string {
  return splitFences(markdown)
    .map((part) => {
      if (part.fenced) return part.text;
      return part.text.replace(
        WIKI_LINK,
        (_whole, rawTarget: string, alias?: string) => {
          const target = rawTarget.trim();
          const docId = resolved.get(target);
          if (docId === undefined) return `\`${target}\``;
          return `[${alias?.trim() || target}](${DOC_SCHEME}${docId})`;
        },
      );
    })
    .join("");
}
