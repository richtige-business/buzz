// Integration: the extraction → derivation chain that powers the Brain view.
// Two cortex notes linked by a [[wikilink]] must produce an edge that carries
// its reason (the shared entity value).

import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import test from "node:test";

import { cortexToFacetNodes } from "./cortexToFacetNodes.ts";
import { derive } from "./derive.ts";
import { layout } from "./layout.ts";

function note(path, front, body = "") {
  const fm = Object.entries(front)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
  return { path, content: `---\n${fm}\n---\n${body}` };
}

test("a wikilink between two notes derives an edge carrying its reason", () => {
  const nodes = cortexToFacetNodes([
    note("brains/a.md", { type: "concept" }, "See [[b]] for details."),
    note("brains/b.md", { type: "concept" }, "Standalone."),
  ]);
  const graph = derive(nodes);

  const edge = graph.edges.find(
    (e) =>
      (e.a === "brains/a" && e.b === "brains/b") ||
      (e.a === "brains/b" && e.b === "brains/a"),
  );
  assert.ok(edge, `expected an a↔b edge, got: ${JSON.stringify(graph.edges)}`);
  assert.equal(edge.facetType, "entity");
  assert.equal(
    edge.value,
    "b",
    "the edge must name the shared value that produced it",
  );
});

test("layout places every node without overlap and reports a canvas size", () => {
  const nodes = cortexToFacetNodes([
    note("a.md", { type: "concept" }, "[[b]]"),
    note("b.md", { type: "concept" }, "[[c]]"),
    note("c.md", { type: "concept" }, ""),
  ]);
  const { placed, width, height } = layout(derive(nodes));

  assert.equal(placed.length, 3);
  assert.ok(width > 0 && height > 0);
  // Non-overlap is the engine's one guaranteed property.
  for (let i = 0; i < placed.length; i += 1) {
    for (let j = i + 1; j < placed.length; j += 1) {
      const d = Math.hypot(
        placed[i].x - placed[j].x,
        placed[i].y - placed[j].y,
      );
      assert.ok(d > placed[i].r + placed[j].r, `nodes ${i} and ${j} overlap`);
    }
  }
});

test("layout keeps a production-sized 278-node graph off the interaction hot path", () => {
  const nodes = Array.from({ length: 278 }, (_, index) => ({
    id: `node-${index}`,
    kind: "knowledge",
    title: `Node ${index}`,
    body: "",
    facets: [],
  }));
  const edges = Array.from({ length: 2_530 }, (_, index) => ({
    a: `node-${index % nodes.length}`,
    b: `node-${(index * 17 + 1) % nodes.length}`,
    facetType: "entity",
    value: `relationship-${index}`,
    weight: 1,
    confidence: 1,
  })).filter((edge) => edge.a !== edge.b);

  const startedAt = performance.now();
  const result = layout({ nodes, hubs: [], edges });
  const elapsed = performance.now() - startedAt;

  assert.equal(result.placed.length, nodes.length);
  assert.ok(
    elapsed < 500,
    `expected production layout under 500ms, took ${elapsed.toFixed(1)}ms`,
  );
});
