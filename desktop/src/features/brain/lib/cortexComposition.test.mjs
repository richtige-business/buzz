import assert from "node:assert/strict";
import test from "node:test";

import { cortexToFacetNodes, derive } from "@/features/brain/engine";

import { loadBrainGraph } from "./buildBrainGraph.ts";
import { composeCortex } from "./cortexComposition.ts";

function module(id, parentId, files) {
  return {
    id,
    title: id,
    parentId,
    source: "local",
    visibility: "private",
    files,
  };
}

function note(path, body = "") {
  return { path, content: `---\ntype: concept\n---\n${body}` };
}

test("includes nested mounted modules without changing document IDs", () => {
  const files = composeCortex(
    [
      module("host", null, [note("brains/host.md")]),
      module("sub-brain", "host", [note("brains/sub-brain/note.md")]),
    ],
    ["host"],
  );

  assert.deepEqual(
    cortexToFacetNodes(files).map((node) => node.id),
    ["brains/host", "brains/sub-brain/note"],
  );
});

test("uses the first mounted document for duplicate document IDs", () => {
  const files = composeCortex(
    [
      module("first", null, [note("brains/shared.md", "# First")]),
      module("second", null, [note("brains/shared.md", "# Second")]),
    ],
    ["first", "second"],
  );

  assert.deepEqual(files, [note("brains/shared.md", "# First")]);
});

test("excludes unmounted modules from graph nodes and edges", () => {
  const files = composeCortex(
    [
      module("mounted", null, [note("brains/mounted.md")]),
      module("unmounted", null, [note("brains/unmounted.md", "[[mounted]]")]),
    ],
    ["mounted"],
  );
  const graph = derive(cortexToFacetNodes(files));

  assert.deepEqual(
    graph.nodes.map((node) => node.id),
    ["brains/mounted"],
  );
  assert.deepEqual(graph.edges, []);
});

test("derives a graph from an already composed corpus", async () => {
  const { graph } = await loadBrainGraph([note("brains/composed.md")]);

  assert.deepEqual(
    graph.nodes.map((node) => node.id),
    ["brains/composed"],
  );
});
