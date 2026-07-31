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
    hubs: [
      {
        id: "hub:entity:shared",
        facetType: "entity",
        value: "shared",
        members: ["alpha", "beta"],
      },
    ],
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
      { id: "hub:entity:shared", x: 50, y: 50, r: 4.2 },
    ],
    width: 100,
    height: 100,
  },
};

test("buildBrainFlowNodes keeps the selected node visible for preview context", () => {
  const nodes = buildBrainFlowNodes(data, "alpha");
  assert.equal(nodes.find((node) => node.id === "alpha").data.selected, true);
  assert.equal(nodes.find((node) => node.id === "beta").data.selected, false);
  assert.equal(nodes[0].focusable, true);
  assert.equal(nodes[0].ariaRole, "button");
  assert.equal(nodes[0].ariaLabel, "Open Alpha");
  assert.ok(nodes[0].data.d >= 48);
  const hub = nodes.find((node) => node.id === "hub:entity:shared");
  assert.equal(hub.focusable, false);
  assert.equal(hub.ariaRole, "img");
  assert.equal(hub.ariaLabel, "entity: shared");
});

test("buildBrainFlowEdges exposes relationship context without permanent labels", () => {
  const edges = buildBrainFlowEdges(data);
  assert.equal(edges[0].label, undefined);
  assert.equal(edges[0].ariaLabel, "topic: shared");
  assert.equal(edges[0].style.stroke, "hsl(var(--border))");
});
