import assert from "node:assert/strict";
import test from "node:test";

import { resolveGraphNodeVaultPath } from "./resolveGraphNodeVaultPath.ts";

function entry(overrides) {
  return {
    id: 1,
    kind: "folder",
    title: "",
    childCount: 0,
    hasError: false,
    ...overrides,
  };
}

function navItem(vaultPath) {
  return { vaultPath };
}

/**
 * `byFolder` keys: `null` for the vault root, else a `FolderId` — used for
 * `tree()`. `byDoc` keys a `DocId` to the ancestor chain `docAncestors()`
 * returns.
 */
function fakeClient(byFolder, byDoc) {
  return {
    tree: async (folderId) => byFolder.get(folderId) ?? [],
    docAncestors: async (docId) => byDoc.get(docId) ?? [],
  };
}

test("resolves a document under a named destination, one level deep", async () => {
  const client = fakeClient(
    new Map([[null, [entry({ id: 10, kind: "brain", title: "Agents" })]]]),
    new Map([[42, [10]]]),
  );
  const path = await resolveGraphNodeVaultPath(client, [navItem("agents")], 42);
  assert.equal(path, "agents/42");
});

test("resolves a document nested two folders under a named destination", async () => {
  const client = fakeClient(
    new Map([[null, [entry({ id: 10, kind: "brain", title: "Agents" })]]]),
    new Map([[42, [10, 11]]]),
  );
  const path = await resolveGraphNodeVaultPath(client, [navItem("agents")], 42);
  assert.equal(path, "agents/11/42");
});

test("resolves a document directly off the vault root through the Brain destination", async () => {
  const client = fakeClient(
    new Map([[null, [entry({ id: 1000, kind: "brain", title: "Products" })]]]),
    new Map([[7, [1000]]]),
  );
  // The Brain destination's own vaultPath is "" — it never matches a real
  // folder's title, so "Products" (an unpromoted top-level folder) resolves
  // under the root instead.
  const path = await resolveGraphNodeVaultPath(client, [navItem("")], 7);
  assert.equal(path, "/1000/7");
});

test("a document directly at the vault root, with no containing folder at all", async () => {
  const client = fakeClient(new Map(), new Map([[7, []]]));
  const path = await resolveGraphNodeVaultPath(client, [navItem("")], 7);
  assert.equal(path, "/7");
});

test("a destination name that no longer matches any root folder's title still resolves — under the root, not null", async () => {
  // "agents" is a promoted destination, but no root folder is titled
  // "Agents" (display title drifted from the on-disk name) — the old
  // title-matching walk would have failed here. The real ancestor chain
  // still lets this resolve correctly, just as an unpromoted root folder.
  const client = fakeClient(
    new Map([
      [null, [entry({ id: 10, kind: "brain", title: "Something Else" })]],
    ]),
    new Map([[42, [10]]]),
  );
  const path = await resolveGraphNodeVaultPath(client, [navItem("agents")], 42);
  assert.equal(path, "/10/42");
});

test("never title-matches the document itself — the id is trusted, not looked up", async () => {
  // No entry with id 42 exists anywhere in the fake tree; the resolver must
  // still append it, because the document is addressed by the real id the
  // caller already has, never by title.
  const client = fakeClient(
    new Map([[null, [entry({ id: 10, kind: "brain", title: "Agents" })]]]),
    new Map([[42, [10]]]),
  );
  const path = await resolveGraphNodeVaultPath(client, [navItem("agents")], 42);
  assert.equal(path, "agents/42");
});
