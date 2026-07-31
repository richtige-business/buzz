import assert from "node:assert/strict";
import test from "node:test";

import {
  PERSONAL_CORTEX_MODULE_ID,
  importPersonalCortex,
} from "./cortexImport.ts";
import {
  RELAY_CORTEX_MODULE_ID,
  createCortexRuntime,
  createLocalCortexSource,
  createRelayCortexSource,
} from "./cortexSources.ts";

const preservedContent =
  '---\r\ntitle: "Keep: exact"\r\ntags: [one, two]\r\n---\r\n# Body  \r\n';

test("derives Cortex, Brain, and nested Sub-Brain modules from a production-sized vault", async () => {
  const filler = Array.from({ length: 272 }, (_, index) => ({
    path: `brains/products-brain/concepts/concept-${index}.md`,
    content: `---\ntype: concept\ntags: [product]\n---\n# Concept ${index}`,
  }));
  const imported = await importPersonalCortex("/vault", async (path) => ({
    sourcePath: path,
    fileCount: 278,
    files: [
      { path: "cortex.md", content: preservedContent },
      { path: "brains/index.md", content: "---\ntype: index\n---\n# Brains" },
      {
        path: "brains/products-brain/products-brain.md",
        content: "---\ntype: index\n---\n# Products Brain",
      },
      {
        path: "brains/products-brain/medigen-brain/medigen-brain.md",
        content: "---\ntype: index\n---\n# Medigen Brain",
      },
      {
        path: "brains/products-brain/medigen-brain/overview.md",
        content: preservedContent,
      },
      {
        path: "archive/index.md",
        content: "---\ntype: index\n---\n# Archive",
      },
      ...filler,
    ],
  }));

  assert.equal(imported.length, 4);
  assert.deepEqual(
    imported.map(({ id, title, parentId }) => ({ id, title, parentId })),
    [
      { id: PERSONAL_CORTEX_MODULE_ID, title: "Cortex", parentId: null },
      {
        id: `${PERSONAL_CORTEX_MODULE_ID}:brains`,
        title: "Brains",
        parentId: PERSONAL_CORTEX_MODULE_ID,
      },
      {
        id: `${PERSONAL_CORTEX_MODULE_ID}:brains/products-brain`,
        title: "Products Brain",
        parentId: `${PERSONAL_CORTEX_MODULE_ID}:brains`,
      },
      {
        id: `${PERSONAL_CORTEX_MODULE_ID}:brains/products-brain/medigen-brain`,
        title: "Medigen Brain",
        parentId: `${PERSONAL_CORTEX_MODULE_ID}:brains/products-brain`,
      },
    ],
  );
  assert.equal(imported[2].files.length, 273);
  assert.equal(imported[3].files[1].content, preservedContent);
  assert.equal(
    imported.some((module) => module.id.endsWith(":archive")),
    false,
  );
});

test("wraps existing relay files in a stable module without changing content", async () => {
  const source = createRelayCortexSource({
    readFiles: async () => [
      { path: "relay/shared.md", content: preservedContent },
    ],
    subscribe: async () => () => {},
  });

  const [module] = await source.load();

  assert.equal(module.id, RELAY_CORTEX_MODULE_ID);
  assert.equal(module.source, "relay");
  assert.equal(module.visibility, "shared");
  assert.equal(module.files[0].content, preservedContent);
});

test("the runtime reloads only the affected source and preserves the other module", async () => {
  let localChange = () => {};
  let relayChange = () => {};
  let localLoads = 0;
  let relayLoads = 0;
  const snapshots = [];

  const local = createLocalCortexSource("/vault", {
    importModules: async () => {
      localLoads += 1;
      return [
        {
          id: PERSONAL_CORTEX_MODULE_ID,
          title: "Cortex",
          parentId: null,
          source: "local",
          visibility: "private",
          files: [{ path: "local.md", content: `local-${localLoads}` }],
        },
      ];
    },
    startWatch: async () => {},
    onChanged: async (callback) => {
      localChange = callback;
      return () => {};
    },
  });
  const relay = createRelayCortexSource({
    readFiles: async () => {
      relayLoads += 1;
      return [{ path: "relay.md", content: `relay-${relayLoads}` }];
    },
    subscribe: async (callback) => {
      relayChange = callback;
      return () => {};
    },
  });
  const runtime = createCortexRuntime([local, relay], [RELAY_CORTEX_MODULE_ID]);

  assert.deepEqual(
    (await runtime.load()).map((module) => module.files[0]?.content),
    ["local-1", "relay-1"],
  );
  await runtime.subscribe((modules) =>
    snapshots.push(modules.map((module) => module.files[0]?.content)),
  );
  localChange();
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(localLoads, 2);
  assert.equal(relayLoads, 1);
  assert.deepEqual(snapshots, [["local-2", "relay-1"]]);

  relayChange();
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(localLoads, 2);
  assert.equal(relayLoads, 2);
  assert.deepEqual(snapshots, [
    ["local-2", "relay-1"],
    ["local-2", "relay-2"],
  ]);
});
