import assert from "node:assert/strict";
import test from "node:test";

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { BrainGraph3D, createBrainSceneData } from "./BrainGraph3D.tsx";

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

test("createBrainSceneData preserves the Cortex graph for the 3D renderer", () => {
  assert.deepEqual(createBrainSceneData(data), {
    nodes: [
      { id: "alpha", title: "Alpha", color: "#6366f1", weight: 6.4 },
      { id: "beta", title: "Beta", color: "#06b6d4", weight: 6.4 },
    ],
    edges: [{ source: "alpha", target: "beta" }],
  });
});

test("BrainGraph3D exposes a WebGL loading surface with orbit and zoom guidance", () => {
  const html = renderToStaticMarkup(
    React.createElement(BrainGraph3D, {
      data,
      selectedNodeId: "alpha",
      onNodeSelect() {},
    }),
  );

  assert.match(html, /aria-label="Interactive 3D Cortex brain"/);
  assert.match(html, /data-brain-webgl-mount="true"/);
  assert.match(html, /role="status"/);
  assert.match(html, /Loading 3D brain/);
  assert.match(html, /drag to rotate/);
  assert.match(html, /scroll to zoom/);
  assert.doesNotMatch(html, /<svg/);
  assert.doesNotMatch(html, /Orbit brain left/);
});
