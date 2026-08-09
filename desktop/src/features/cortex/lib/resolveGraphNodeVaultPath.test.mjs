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

/** `byFolder` keys: `null` for the vault root, else a `FolderId`. */
function fakeClient(byFolder) {
  return {
    tree: async (folderId) => byFolder.get(folderId) ?? [],
  };
}

test("resolves a document under a named destination, one level deep", async () => {
  const client = fakeClient(
    new Map([[null, [entry({ id: 10, kind: "brain", title: "Agents" })]]]),
  );
  const path = await resolveGraphNodeVaultPath(
    client,
    [navItem("agents")],
    "agents/codex-runtime.md",
    42,
  );
  assert.equal(path, "agents/42");
});

test("resolves a document nested two folders under a named destination", async () => {
  const client = fakeClient(
    new Map([
      [null, [entry({ id: 10, kind: "brain", title: "Agents" })]],
      [10, [entry({ id: 11, kind: "sub_brain", title: "Codex" })]],
    ]),
  );
  const path = await resolveGraphNodeVaultPath(
    client,
    [navItem("agents")],
    "agents/codex/runtime.md",
    42,
  );
  assert.equal(path, "agents/11/42");
});

test("resolves a document directly off the vault root through the Brain destination", async () => {
  const client = fakeClient(
    new Map([[null, [entry({ id: 1000, kind: "brain", title: "Products" })]]]),
  );
  // The Brain destination's own vaultPath is "" — no segment names it, so
  // "Products" is matched against the root's own children.
  const path = await resolveGraphNodeVaultPath(
    client,
    [navItem("")],
    "Products/note-001.md",
    7,
  );
  assert.equal(path, "/1000/7");
});

test("returns null when a folder segment's title does not match anything", async () => {
  const client = fakeClient(new Map([[null, [entry({ id: 10, title: "Agents" })]]]));
  const path = await resolveGraphNodeVaultPath(
    client,
    [navItem("agents")],
    "agents/ghost-folder/note.md",
    42,
  );
  assert.equal(path, null);
});

test("returns null when the named destination's own top folder cannot be found", async () => {
  const client = fakeClient(new Map([[null, []]]));
  const path = await resolveGraphNodeVaultPath(
    client,
    [navItem("agents")],
    "agents/note.md",
    42,
  );
  assert.equal(path, null);
});

test("never title-matches the document itself — the id is trusted, not looked up", async () => {
  // No entry with id 42 exists anywhere in the fake tree; the resolver must
  // still append it, because the final segment is never resolved by title.
  const client = fakeClient(
    new Map([[null, [entry({ id: 10, kind: "brain", title: "Agents" })]]]),
  );
  const path = await resolveGraphNodeVaultPath(
    client,
    [navItem("agents")],
    "agents/whatever-the-filename-is.md",
    42,
  );
  assert.equal(path, "agents/42");
});
