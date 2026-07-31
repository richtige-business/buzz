import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  BIG_BRAIN_MODEL_SOURCE,
  BIG_BRAIN_MODEL_URL,
  createBigBrainInteriorPositions,
  createBigBrainSceneData,
  readBigBrainThemeColors,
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

test("the 3D payload records its intended Free_Brain.obj identity and shape", () => {
  assert.equal(BIG_BRAIN_MODEL_URL, "/big-brain-model.json");
  assert.deepEqual(BIG_BRAIN_MODEL_SOURCE, {
    name: "Free_Brain.obj",
    sha256: "b320fca9c990bf914e441ac0604b837258cec5b7a2ec1698b93dffe61aa16503",
    vertices: 5_559,
    triangles: 11_200,
  });

  const payload = readFileSync(
    new URL("../../../../public/big-brain-model.json", import.meta.url),
  );
  assert.equal(
    createHash("sha256").update(payload).digest("hex"),
    "e049bed90578dbffbb07110aac539ed8fc53d0c68cfe5b760fa6725c3bbf4fa7",
  );
  const model = JSON.parse(payload.toString("utf8"));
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
    [
      ...resolveBigBrainActivity(
        scene,
        new Set(["file:vault:beta.md"]),
        null,
        null,
      ),
    ],
    ["file:vault:beta.md"],
  );
  assert.deepEqual(
    [
      ...resolveBigBrainActivity(
        scene,
        new Set(["brain:root"]),
        "file:vault:alpha.md",
        null,
      ),
    ].sort(),
    ["file:vault:alpha.md", "file:vault:beta.md"],
  );
});

test("selected document paints itself and all direct neighbours after click", () => {
  const scene = createBigBrainSceneData(corpus);
  assert.deepEqual(
    [
      ...resolveBigBrainActivity(scene, null, null, "file:vault:alpha.md"),
    ].sort(),
    ["file:vault:alpha.md", "file:vault:beta.md"],
  );
});

test("interior placement never overlaps when the graph outgrows the baked pool", () => {
  const positions = createBigBrainInteriorPositions(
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
});

test("WebGL theme colors are read from Buzz semantic CSS variables", () => {
  const values = new Map([
    ["--background", "220 20% 10%"],
    ["--foreground", "210 40% 98%"],
    ["--primary", "217 91% 60%"],
    ["--muted-foreground", "215 20% 65%"],
    ["--border", "217 19% 27%"],
  ]);
  const theme = readBigBrainThemeColors({
    getPropertyValue(name) {
      return values.get(name) ?? "";
    },
  });

  assert.deepEqual(theme, {
    background: "hsl(220, 20%, 10%)",
    foreground: "hsl(210, 40%, 98%)",
    primary: "hsl(217, 91%, 60%)",
    mutedForeground: "hsl(215, 20%, 65%)",
    border: "hsl(217, 19%, 27%)",
  });
});

test("renderer invalidates on interaction and theme changes without an idle loop", () => {
  const source = readFileSync(
    new URL("./BigBrainView3D.tsx", import.meta.url),
    "utf8",
  );

  assert.match(
    source,
    /activeControls\.addEventListener\("change", requestRender\)/,
  );
  assert.match(source, /new MutationObserver\(applyTheme\)/);
  assert.match(source, /themeObserver\.disconnect\(\)/);
  assert.match(source, /catch \(error\)[\s\S]*releaseResources\(\)/);
  assert.match(source, /renderer\.forceContextLoss\(\)/);
  assert.doesNotMatch(source, /requestAnimationFrame\(tick\)/);
});
