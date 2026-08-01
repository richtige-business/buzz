import assert from "node:assert/strict";
import test from "node:test";

import { stripWikilinks, wikilinkTargets } from "./wikilink.ts";

test("collects every wikilink target once", () => {
  const targets = wikilinkTargets(
    "[[A]] then [[B|alias]] then [[A]] and [[C#head]]",
  );
  assert.deepEqual(targets, ["A", "B", "C"]);
});

test("a resolved link renders as its alias, an unresolved one as dimmed text", () => {
  const markdown = "see [[Vision|the vision]] and [[Ghost]]";
  const rendered = stripWikilinks(markdown, new Map([["Vision", 12]]));

  assert.match(rendered, /\[the vision\]\(cortex:\/\/doc\/12\)/);
  assert.match(
    rendered,
    /`Ghost`/,
    "an unresolved link must not become a link",
  );
});

test("a resolved link without an alias renders as its target", () => {
  const rendered = stripWikilinks("[[Roadmap]]", new Map([["Roadmap", 3]]));
  assert.match(rendered, /\[Roadmap\]\(cortex:\/\/doc\/3\)/);
});

test("wikilinks inside code fences are left alone", () => {
  const markdown = "```\n[[NotALink]]\n```\n[[Real]]";
  const rendered = stripWikilinks(markdown, new Map([["Real", 1]]));

  assert.match(rendered, /\[\[NotALink\]\]/, "the fence content is untouched");
  assert.match(rendered, /\[Real\]\(cortex:\/\/doc\/1\)/);
});
