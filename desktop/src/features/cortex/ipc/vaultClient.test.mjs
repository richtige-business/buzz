import assert from "node:assert/strict";
import test from "node:test";

import { createVaultClient } from "./vaultClient.ts";

function stubInvoke(responses) {
  const calls = [];
  const invoke = async (command, args) => {
    calls.push({ command, args });
    if (!(command in responses))
      throw new Error(`unexpected command ${command}`);
    return responses[command];
  };
  return { invoke, calls };
}

const noopListen = async () => () => {};

test("openVault passes the path and camel-cases the status", async () => {
  const { invoke, calls } = stubInvoke({
    cortex_open_vault: { doc_count: 622, indexing: true, rebuilt: false },
  });
  const client = createVaultClient(invoke, noopListen);

  const status = await client.openVault("/vault", ["archive"]);

  assert.deepEqual(calls, [
    {
      command: "cortex_open_vault",
      args: { path: "/vault", ignores: ["archive"] },
    },
  ]);
  assert.deepEqual(status, { docCount: 622, indexing: true, rebuilt: false });
});

test("tree camel-cases entries and passes a null folder for the root", async () => {
  const { invoke, calls } = stubInvoke({
    cortex_tree: [
      {
        id: 1,
        kind: "brain",
        title: "Vision",
        child_count: 4,
        has_error: false,
      },
      {
        id: 9,
        kind: "document",
        title: "Note",
        child_count: 0,
        has_error: true,
      },
    ],
  });
  const client = createVaultClient(invoke, noopListen);

  const rows = await client.tree(null);

  assert.deepEqual(calls[0].args, { folderId: null });
  assert.deepEqual(rows, [
    { id: 1, kind: "brain", title: "Vision", childCount: 4, hasError: false },
    { id: 9, kind: "document", title: "Note", childCount: 0, hasError: true },
  ]);
});

test("docMeta camel-cases the parse error and keeps breadcrumb titles", async () => {
  const { invoke } = stubInvoke({
    cortex_doc_meta: {
      id: 7,
      title: "Spec",
      breadcrumb: ["Products", "CMNDR"],
      headings: [{ level: 1, text: "Spec", line: 1 }],
      tags: ["alpha"],
      parse_error: "frontmatter: bad",
    },
  });
  const client = createVaultClient(invoke, noopListen);

  const meta = await client.docMeta(7);

  assert.equal(meta.parseError, "frontmatter: bad");
  assert.deepEqual(meta.breadcrumb, ["Products", "CMNDR"]);
  assert.deepEqual(meta.headings, [{ level: 1, text: "Spec", line: 1 }]);
});

test("backlinks camel-case docId and preserve a null alias", async () => {
  const { invoke } = stubInvoke({
    cortex_backlinks: [{ doc_id: 3, title: "Source", line: 12, alias: null }],
  });
  const client = createVaultClient(invoke, noopListen);

  assert.deepEqual(await client.backlinks(7), [
    { docId: 3, title: "Source", line: 12, alias: null },
  ]);
});

test("graphNodes camel-cases node identity, tags and resolved links", async () => {
  const { invoke, calls } = stubInvoke({
    cortex_graph_nodes: [
      {
        id: 7,
        rel_path: "brains/products-brain/spec.md",
        title: "Spec",
        tags: ["alpha"],
        links: [
          {
            to_doc: 9,
            to_rel_path: "agents/researcher.md",
            to_title: "Researcher",
          },
        ],
      },
      {
        id: 9,
        rel_path: "agents/researcher.md",
        title: "Researcher",
        tags: [],
        links: [],
      },
    ],
  });
  const client = createVaultClient(invoke, noopListen);

  const rows = await client.graphNodes();

  assert.deepEqual(calls, [{ command: "cortex_graph_nodes", args: undefined }]);
  assert.deepEqual(rows, [
    {
      docId: 7,
      relPath: "brains/products-brain/spec.md",
      title: "Spec",
      tags: ["alpha"],
      links: [
        { toDoc: 9, toRelPath: "agents/researcher.md", toTitle: "Researcher" },
      ],
    },
    {
      docId: 9,
      relPath: "agents/researcher.md",
      title: "Researcher",
      tags: [],
      links: [],
    },
  ]);
});

test("onDelta camel-cases the payload and returns the unsubscribe", async () => {
  let handler;
  let stopped = false;
  const listen = async (event, fn) => {
    assert.equal(event, "cortex://delta");
    handler = fn;
    return () => {
      stopped = true;
    };
  };
  const client = createVaultClient(async () => null, listen);

  const seen = [];
  const stop = await client.onDelta((delta) => seen.push(delta));
  handler({
    payload: {
      changed_docs: [1, 2],
      removed_docs: [],
      indexing: true,
      watching: true,
    },
  });

  assert.deepEqual(seen, [
    { changedDocs: [1, 2], removedDocs: [], indexing: true, watching: true },
  ]);
  stop();
  assert.equal(stopped, true);
});
