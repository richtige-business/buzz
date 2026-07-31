import assert from "node:assert/strict";
import test from "node:test";

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  BrainSearch,
  moveSearchSelection,
  searchBrainNodes,
} from "./BrainSearch.tsx";

const nodes = [
  {
    id: "research/alpha",
    kind: "knowledge",
    title: "Alpha Research",
    body: "A note about graph retrieval.",
    facets: [
      {
        type: "topic",
        values: [{ raw: "knowledge graphs", canonical: "knowledge graphs" }],
      },
    ],
  },
  {
    id: "memory/beta",
    kind: "memory",
    title: "Beta Memory",
    body: "Alpha is mentioned once.",
    facets: [],
  },
];

test("searchBrainNodes ranks title matches before body matches", () => {
  assert.deepEqual(
    searchBrainNodes(nodes, "alpha").map((result) => result.node.id),
    ["research/alpha", "memory/beta"],
  );
});

test("BrainSearch renders result context and supports bounded keyboard movement", () => {
  const html = renderToStaticMarkup(
    React.createElement(BrainSearch, {
      nodes,
      query: "graph",
      onQueryChange() {},
      onSelect() {},
    }),
  );

  assert.match(html, /Alpha Research/);
  assert.match(html, /research\/alpha/);
  assert.equal(moveSearchSelection(-1, 2, "ArrowDown"), 0);
  assert.equal(moveSearchSelection(0, 2, "ArrowUp"), 1);
});
