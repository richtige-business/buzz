import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  BrainGraph3D,
  createBrainInteriorPositions,
  createBrainSceneData,
} from "./BrainGraph3D.tsx";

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
      {
        id: "alpha",
        title: "Alpha",
        color: "#6366f1",
        weight: 6.4,
        selectable: true,
      },
      {
        id: "beta",
        title: "Beta",
        color: "#06b6d4",
        weight: 6.4,
        selectable: true,
      },
    ],
    edges: [{ source: "alpha", target: "beta" }],
  });
});

test("createBrainSceneData keeps promoted facet hubs and their spokes", () => {
  const hubData = {
    graph: {
      ...data.graph,
      hubs: [
        {
          id: "hub:topic:shared",
          facetType: "topic",
          value: "shared",
          members: ["alpha", "beta"],
        },
      ],
      edges: [
        {
          a: "alpha",
          b: "hub:topic:shared",
          facetType: "topic",
          value: "shared",
          weight: 1,
          confidence: 1,
        },
        {
          a: "beta",
          b: "hub:topic:shared",
          facetType: "topic",
          value: "shared",
          weight: 1,
          confidence: 1,
        },
      ],
    },
    layout: {
      ...data.layout,
      placed: [
        ...data.layout.placed,
        { id: "hub:topic:shared", x: 50, y: 50, r: 4.2 },
      ],
    },
  };

  const scene = createBrainSceneData(hubData);
  assert.deepEqual(scene.nodes.at(-1), {
    id: "hub:topic:shared",
    title: "topic: shared",
    color: "#94a3b8",
    weight: 4.2,
    selectable: false,
  });
  assert.deepEqual(scene.edges, [
    { source: "alpha", target: "hub:topic:shared" },
    { source: "beta", target: "hub:topic:shared" },
  ]);
});

test("createBrainInteriorPositions stays unique beyond the baked point pool", () => {
  const positions = createBrainInteriorPositions(
    [
      [0.1, 0.2, 0.3],
      [-0.2, 0.1, -0.4],
    ],
    1_200,
  );

  assert.equal(positions.length, 1_200);
  assert.equal(
    new Set(positions.map((position) => position.join(":"))).size,
    1_200,
  );
  assert.ok(positions.flat().every(Number.isFinite));
  let minimumDistance = Number.POSITIVE_INFINITY;
  for (let left = 0; left < positions.length; left += 1) {
    for (let right = left + 1; right < positions.length; right += 1) {
      minimumDistance = Math.min(
        minimumDistance,
        Math.hypot(
          positions[left][0] - positions[right][0],
          positions[left][1] - positions[right][1],
          positions[left][2] - positions[right][2],
        ),
      );
    }
  }
  assert.ok(minimumDistance >= 0.05, `minimum distance: ${minimumDistance}`);
});

test("createBrainInteriorPositions separates the shipped baked point count", () => {
  const model = JSON.parse(
    readFileSync(
      new URL("../../../../public/brain-model.json", import.meta.url),
      "utf8",
    ),
  );
  const positions = createBrainInteriorPositions(model.interior, 550);
  let minimumDistance = Number.POSITIVE_INFINITY;
  for (let left = 0; left < positions.length; left += 1) {
    for (let right = left + 1; right < positions.length; right += 1) {
      minimumDistance = Math.min(
        minimumDistance,
        Math.hypot(
          positions[left][0] - positions[right][0],
          positions[left][1] - positions[right][1],
          positions[left][2] - positions[right][2],
        ),
      );
    }
  }
  assert.ok(minimumDistance >= 0.05, `minimum distance: ${minimumDistance}`);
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
  assert.match(html, /aria-label="Open Alpha"/);
  assert.match(html, /data-selected="true"/);
  assert.doesNotMatch(html, /<svg/);
  assert.doesNotMatch(html, /Orbit brain left/);
});
