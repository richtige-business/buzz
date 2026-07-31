import assert from "node:assert/strict";
import test from "node:test";

import { buildBrainFlowEdges, buildBrainFlowNodes } from "./BrainGraphFlow.tsx";

const data = {
  graph: {
    nodes: [
      {
        id: "alpha",
        kind: "knowledge",
        title: "Alpha",
        body: "",
        facets: [],
      },
      {
        id: "beta",
        kind: "agent",
        title: "Beta",
        body: "",
        facets: [],
      },
    ],
    hubs: [],
    edges: [
      {
        a: "alpha",
        b: "beta",
        facetType: "topic",
        value: "shared",
        weight: 2,
        confidence: 1,
      },
    ],
  },
  layout: {
    placed: [
      { id: "alpha", x: 20, y: 30, r: 6.4 },
      { id: "beta", x: 80, y: 70, r: 6.4 },
    ],
    width: 100,
    height: 100,
  },
};

test("buildBrainFlowNodes keeps the selected node visible for preview context", () => {
  const nodes = buildBrainFlowNodes(data, "alpha");
  assert.equal(nodes.find((node) => node.id === "alpha").data.selected, true);
  assert.equal(nodes.find((node) => node.id === "beta").data.selected, false);
});

test("buildBrainFlowEdges names every facet relationship", () => {
  const edges = buildBrainFlowEdges(data);
  assert.equal(edges[0].label, "topic: shared");
  assert.equal(edges[0].style.stroke, "hsl(var(--border))");
});
