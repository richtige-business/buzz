import assert from "node:assert/strict";
import test from "node:test";

import { vaultToFacetNodes } from "./vaultToFacetNodes.ts";

function facetValues(node, type) {
  return (node.facets.find((f) => f.type === type)?.values ?? []).map(
    (v) => v.canonical,
  );
}

function row(relPath, { title = relPath, tags = [], links = [] } = {}) {
  return { docId: 1, relPath, title, tags, links };
}

test("rows become nodes keyed by the vault-relative path, .md suffix stripped", () => {
  const nodes = vaultToFacetNodes([
    row("brains/products-brain/spec.md", { title: "Spec" }),
  ]);
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].id, "brains/products-brain/spec");
  assert.equal(nodes[0].title, "Spec");
});

test("derives node kind from the vault path", () => {
  const nodes = vaultToFacetNodes([
    row("agents/researcher.md"),
    row("memory/general/m1.md"),
    row("connections/supabase.md"),
    row("capabilities/research/SKILL.md"),
    row("brains/products-brain/products-brain.md"),
  ]);
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n.kind]));
  assert.equal(byId["agents/researcher"], "agent");
  assert.equal(byId["memory/general/m1"], "memory");
  assert.equal(byId["connections/supabase"], "connector");
  assert.equal(byId["capabilities/research/SKILL"], "capability");
  assert.equal(byId["brains/products-brain/products-brain"], "knowledge");
});

test("shared tags become a normalised topic facet", () => {
  const [node] = vaultToFacetNodes([
    row("concepts/deins.md", {
      tags: ["Multi Agent", "canvas", "Multi Agent"],
    }),
  ]);
  const topics = facetValues(node, "topic");
  assert.ok(topics.includes("multi-agent"), `topics: ${topics}`);
  assert.ok(topics.includes("canvas"));
  // deduped: "Multi Agent" appears twice but canonicalises once.
  assert.equal(topics.filter((t) => t === "multi-agent").length, 1);
});

test("a resolved link becomes an entity facet naming the target", () => {
  const [node] = vaultToFacetNodes([
    row("brains/a.md", {
      links: [
        { toDoc: 2, toRelPath: "brains/b.md", toTitle: "B" },
        {
          toDoc: 3,
          toRelPath: "brains/some-brain.md",
          toTitle: "Some Brain",
        },
      ],
    }),
  ]);
  const entities = facetValues(node, "entity");
  assert.ok(entities.includes("a"), `own name missing: ${entities}`);
  assert.ok(entities.includes("b"), `link target missing: ${entities}`);
  assert.ok(
    entities.includes("some-brain"),
    `second link target missing: ${entities}`,
  );
});

test("a document with no tags and no links still gets an entity facet naming itself", () => {
  const [node] = vaultToFacetNodes([row("x/plain-note.md")]);
  assert.equal(facetValues(node, "topic").length, 0);
  assert.deepEqual(facetValues(node, "entity"), ["plain-note"]);
});

test("multiple rows each become their own node", () => {
  const nodes = vaultToFacetNodes([
    row("a.md", { title: "A" }),
    row("b.md", { title: "B" }),
  ]);
  assert.deepEqual(
    nodes.map((n) => n.id),
    ["a", "b"],
  );
});
