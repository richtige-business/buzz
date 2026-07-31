import assert from "node:assert/strict";
import test from "node:test";

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { BrainGraph3D, projectBrainGraph3D } from "./BrainGraph3D.tsx";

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
        weight: 1,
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

test("projectBrainGraph3D adds deterministic depth and responds to orbit", () => {
  const front = projectBrainGraph3D(data, 0, 0);
  const orbited = projectBrainGraph3D(data, 0.8, 0.2);

  assert.equal(front.length, 2);
  assert.notEqual(front[0].z, front[1].z);
  assert.notEqual(front[0].x, orbited[0].x);
});

test("BrainGraph3D renders interactive projected nodes and dendrites", () => {
  const html = renderToStaticMarkup(
    React.createElement(BrainGraph3D, {
      data,
      selectedNodeId: "alpha",
      onNodeSelect() {},
    }),
  );

  assert.match(html, /aria-label="Open Alpha"/);
  assert.match(html, /data-selected="true"/);
  assert.match(html, /topic: shared/);
});
