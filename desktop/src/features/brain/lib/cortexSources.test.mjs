import assert from "node:assert/strict";
import test from "node:test";

import {
  PERSONAL_CORTEX_MODULE_ID,
  importPersonalCortex,
} from "./cortexImport.ts";
import {
  RELAY_CORTEX_MODULE_ID,
  createLocalCortexSource,
  createRelayCortexSource,
} from "./cortexSources.ts";

const preservedContent =
  '---\r\ntitle: "Keep: exact"\r\ntags: [one, two]\r\n---\r\n# Body  \r\n';

test("imports an existing vault as one stable personal module without changing content", async () => {
  const imported = await importPersonalCortex("/vault", async (path) => ({
    sourcePath: path,
    fileCount: 1,
    files: [{ path: "brains/exact.md", content: preservedContent }],
  }));

  assert.deepEqual(imported, {
    id: PERSONAL_CORTEX_MODULE_ID,
    title: "Personal Cortex",
    parentId: null,
    source: "local",
    visibility: "private",
    files: [{ path: "brains/exact.md", content: preservedContent }],
  });
  assert.equal(imported.files[0].content, preservedContent);
});

test("wraps existing relay files in a stable module without changing content", async () => {
  const source = createRelayCortexSource({
    readFiles: async () => [
      { path: "relay/shared.md", content: preservedContent },
    ],
    subscribe: async () => () => {},
  });

  const module = await source.load();

  assert.equal(module.id, RELAY_CORTEX_MODULE_ID);
  assert.equal(module.source, "relay");
  assert.equal(module.visibility, "shared");
  assert.equal(module.files[0].content, preservedContent);
});

test("a live update reloads only the affected module", async () => {
  let localChange = () => {};
  let relayChange = () => {};
  let localLoads = 0;
  let relayLoads = 0;
  const updates = [];

  const local = createLocalCortexSource("/vault", {
    importModule: async () => {
      localLoads += 1;
      return {
        id: PERSONAL_CORTEX_MODULE_ID,
        title: "Personal Cortex",
        parentId: null,
        source: "local",
        visibility: "private",
        files: [{ path: "local.md", content: preservedContent }],
      };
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
      return [{ path: "relay.md", content: preservedContent }];
    },
    subscribe: async (callback) => {
      relayChange = callback;
      return () => {};
    },
  });

  await local.subscribe((module) => updates.push(module.id));
  await relay.subscribe((module) => updates.push(module.id));
  localChange();
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(localLoads, 1);
  assert.equal(relayLoads, 0);
  assert.deepEqual(updates, [PERSONAL_CORTEX_MODULE_ID]);

  relayChange();
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(localLoads, 1);
  assert.equal(relayLoads, 1);
  assert.deepEqual(updates, [
    PERSONAL_CORTEX_MODULE_ID,
    RELAY_CORTEX_MODULE_ID,
  ]);
});
