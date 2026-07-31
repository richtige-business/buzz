import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  BIG_BRAIN_MODEL_SOURCE,
  BIG_BRAIN_MODEL_URL,
  createBigBrainSceneData,
  resolveBigBrainActivity,
} from "./BigBrainView3D.tsx";

const corpus = {
  files: [
    {
      id: "file:vault:alpha.md",
      name: "alpha.md",
      path: "alpha.md",
      content: "# Alpha",
      body: "# Alpha",
      frontmatter: {},
      wikiLinks: [],
      moduleId: "vault",
      moduleTitle: "Cortex",
      vaultId: "vault",
      folderId: null,
      source: { type: "local", path: "/cortex" },
      visibility: "private",
    },
  ],
  folders: [],
  rootFolderIds: [],
  nodes: [
    {
      id: "brain:root",
      title: "Big Brain",
      path: "brain://root",
      weight: 1,
      vaultId: null,
      moduleId: null,
      brain: true,
    },
    {
      id: "file:vault:alpha.md",
      title: "Alpha",
      path: "alpha.md",
      weight: 2,
      vaultId: "vault",
      moduleId: "vault",
    },
    {
      id: "file:vault:beta.md",
      title: "Beta",
      path: "beta.md",
      weight: 1,
      vaultId: "vault",
      moduleId: "vault",
    },
  ],
  edges: [
    {
      id: "wiki:alpha-beta",
      source: "file:vault:alpha.md",
      target: "file:vault:beta.md",
      kind: "wiki",
    },
  ],
  scopes: [],
};

test("the 3D port loads the converted newer Free_Brain.obj payload", () => {
  assert.equal(BIG_BRAIN_MODEL_URL, "/big-brain-model.json");
  assert.deepEqual(BIG_BRAIN_MODEL_SOURCE, {
    name: "Free_Brain.obj",
    sha256: "b320fca9c990bf914e441ac0604b837258cec5b7a2ec1698b93dffe61aa16503",
    vertices: 5_559,
    triangles: 11_200,
  });

  const model = JSON.parse(
    readFileSync(
      new URL("../../../../public/big-brain-model.json", import.meta.url),
      "utf8",
    ),
  );
  assert.deepEqual(model.source, BIG_BRAIN_MODEL_SOURCE);
  assert.equal(model.positions.length / 3, BIG_BRAIN_MODEL_SOURCE.vertices);
  assert.equal(model.indices.length / 3, BIG_BRAIN_MODEL_SOURCE.triangles);
  assert.equal(model.interior.length, 550);
});

test("scene data is projected directly from the Big Brain corpus", () => {
  assert.deepEqual(createBigBrainSceneData(corpus), {
    nodes: [
      {
        id: "brain:root",
        title: "Big Brain",
        color: "#9aa0a6",
        weight: 1,
        selectable: false,
      },
      {
        id: "file:vault:alpha.md",
        title: "Alpha",
        color: "#9aa0a6",
        weight: 2,
        selectable: true,
      },
      {
        id: "file:vault:beta.md",
        title: "Beta",
        color: "#9aa0a6",
        weight: 1,
        selectable: false,
      },
    ],
    edges: [{ source: "file:vault:alpha.md", target: "file:vault:beta.md" }],
  });
});

test("focusedIds paints the same 3D scope while hover includes neighbours", () => {
  const scene = createBigBrainSceneData(corpus);
  assert.deepEqual(
    [...resolveBigBrainActivity(scene, new Set(["file:vault:beta.md"]), null)],
    ["file:vault:beta.md"],
  );
  assert.deepEqual(
    [
      ...resolveBigBrainActivity(
        scene,
        new Set(["brain:root"]),
        "file:vault:alpha.md",
      ),
    ].sort(),
    ["file:vault:alpha.md", "file:vault:beta.md"],
  );
});
