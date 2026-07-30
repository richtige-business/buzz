import assert from "node:assert/strict";
import test from "node:test";

import { cortexToFacetNodes } from "./cortexToFacetNodes.ts";

// A minimal cortex note.
function note(path, front, body = "") {
  const fm = Object.entries(front)
    .map(([k, v]) =>
      Array.isArray(v) ? `${k}: [${v.join(", ")}]` : `${k}: ${v}`,
    )
    .join("\n");
  return { path, content: `---\n${fm}\n---\n${body}` };
}

function facetValues(node, type) {
  return (node.facets.find((f) => f.type === type)?.values ?? []).map(
    (v) => v.canonical,
  );
}

test("derives node kind from the vault path", () => {
  const files = [
    note("agents/researcher.md", { type: "agent" }),
    note("memory/general/m1.md", { type: "memory" }),
    note("connections/supabase.md", { type: "connection" }),
    note("capabilities/research/SKILL.md", { type: "capability" }),
    note("brains/products-brain/products-brain.md", { type: "brain" }),
  ];
  const byId = Object.fromEntries(
    cortexToFacetNodes(files).map((n) => [n.id, n.kind]),
  );
  assert.equal(byId["agents/researcher"], "agent");
  assert.equal(byId["memory/general/m1"], "memory");
  assert.equal(byId["connections/supabase"], "connector");
  assert.equal(byId["capabilities/research/SKILL"], "capability");
  assert.equal(byId["brains/products-brain/products-brain"], "knowledge");
});

test("frontmatter tags become normalised topic facet values", () => {
  const [node] = cortexToFacetNodes([
    note("concepts/deins.md", {
      type: "concept",
      tags: ["Multi Agent", "canvas", "Multi Agent"],
    }),
  ]);
  const topics = facetValues(node, "topic");
  assert.ok(topics.includes("multi-agent"), `topics: ${topics}`);
  assert.ok(topics.includes("canvas"));
  // deduped: "Multi Agent" appears twice but canonicalises once.
  assert.equal(topics.filter((t) => t === "multi-agent").length, 1);
});

test("wikilinks in the body and the note's own name become entity facet values", () => {
  const [node] = cortexToFacetNodes([
    note(
      "brains/a.md",
      { type: "concept" },
      "Links to [[b]] and [[Some Brain|alias]].",
    ),
  ]);
  const entities = facetValues(node, "entity");
  assert.ok(entities.includes("a"), `own name missing: ${entities}`);
  assert.ok(entities.includes("b"), `link target missing: ${entities}`);
  assert.ok(
    entities.includes("some-brain"),
    `aliased link target missing: ${entities}`,
  );
});

test("created / last_updated become time facet values", () => {
  const [node] = cortexToFacetNodes([
    note("projects/p.md", {
      type: "project",
      created: "2026-07-24",
      last_updated: "2026-07-30",
    }),
  ]);
  const times = facetValues(node, "time");
  assert.ok(times.includes("2026-07-24"), `times: ${times}`);
  assert.ok(times.includes("2026-07-30"));
});

test("title falls back to first heading, then basename", () => {
  const [withHeading] = cortexToFacetNodes([
    note("x/withHeading.md", { type: "concept" }, "# Real Title\n\nbody"),
  ]);
  assert.equal(withHeading.title, "Real Title");

  const [noHeading] = cortexToFacetNodes([
    note("x/plain-note.md", { type: "concept" }, "body only"),
  ]);
  assert.equal(noHeading.title, "plain-note");
});

test("files without frontmatter are skipped, not thrown on", () => {
  const nodes = cortexToFacetNodes([
    { path: "raw/dump.md", content: "no frontmatter here" },
    note("concepts/ok.md", { type: "concept" }),
  ]);
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].id, "concepts/ok");
});
