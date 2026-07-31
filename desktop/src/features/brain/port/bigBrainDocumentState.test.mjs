import assert from "node:assert/strict";
import test from "node:test";

import {
  BIG_BRAIN_AUTOSAVE_MS,
  acknowledgeBigBrainDocumentSave,
  createBigBrainDocumentState,
  editBigBrainDocument,
  persistBigBrainDocument,
  reconcileBigBrainDocuments,
  replaceBigBrainDocumentWithDisk,
  resolveBigBrainDocumentConflict,
  scheduleBigBrainAutosave,
} from "./bigBrainDocumentState.ts";

const alpha = {
  id: "file:personal-cortex:notes/alpha.md",
  name: "alpha.md",
  path: "notes/alpha.md",
  content: "# Alpha\n",
  source: "local",
};
const beta = {
  ...alpha,
  id: "file:personal-cortex:notes/beta.md",
  name: "beta.md",
  path: "notes/beta.md",
  content: "# Beta\n",
};

test("dirty drafts survive document switches and clean corpus refreshes", () => {
  let state = createBigBrainDocumentState([alpha, beta]);
  state = editBigBrainDocument(state, alpha.id, "# Alpha draft\n");
  state = reconcileBigBrainDocuments(state, [alpha, beta]);

  assert.equal(state.files[alpha.id].draftContent, "# Alpha draft\n");
  assert.equal(state.files[alpha.id].fileId, alpha.id);
  assert.equal(state.files[alpha.id].dirty, true);
  assert.equal(state.files[beta.id].draftContent, "# Beta\n");
});

test("watcher refresh protects a dirty draft and records baseline/disk/draft conflict", () => {
  let state = createBigBrainDocumentState([alpha]);
  state = editBigBrainDocument(state, alpha.id, "# Alpha draft\n");
  state = reconcileBigBrainDocuments(state, [
    { ...alpha, content: "# Alpha changed on disk\n" },
  ]);

  assert.deepEqual(state.files[alpha.id].conflict, {
    baselineContent: "# Alpha\n",
    diskContent: "# Alpha changed on disk\n",
    draftContent: "# Alpha draft\n",
  });
  assert.equal(state.files[alpha.id].draftContent, "# Alpha draft\n");
});

test("Use disk replaces the draft while Overwrite acknowledgement preserves newer typing", () => {
  let state = createBigBrainDocumentState([alpha]);
  state = editBigBrainDocument(state, alpha.id, "# Alpha draft\n");
  state = reconcileBigBrainDocuments(state, [
    { ...alpha, content: "# Alpha changed on disk\n" },
  ]);

  const diskState = resolveBigBrainDocumentConflict(state, alpha.id, "disk");
  assert.equal(
    diskState.files[alpha.id].draftContent,
    "# Alpha changed on disk\n",
  );
  assert.equal(diskState.files[alpha.id].dirty, false);
  assert.equal(diskState.files[alpha.id].conflict, null);

  state = editBigBrainDocument(state, alpha.id, "# Alpha newer draft\n");
  state = acknowledgeBigBrainDocumentSave(state, alpha.id, "# Alpha draft\n");
  assert.equal(state.files[alpha.id].baselineContent, "# Alpha draft\n");
  assert.equal(state.files[alpha.id].draftContent, "# Alpha newer draft\n");
  assert.equal(state.files[alpha.id].dirty, true);
  assert.equal(state.files[alpha.id].conflict, null);
});

test("Use disk applies the content read when the control is clicked", () => {
  let state = createBigBrainDocumentState([alpha]);
  state = editBigBrainDocument(state, alpha.id, "# Alpha draft\n");
  state = reconcileBigBrainDocuments(state, [
    { ...alpha, content: "# First disk change\n" },
  ]);
  state = replaceBigBrainDocumentWithDisk(
    state,
    alpha.id,
    "# Newest disk change\n",
  );

  assert.equal(state.files[alpha.id].draftContent, "# Newest disk change\n");
  assert.equal(state.files[alpha.id].baselineContent, "# Newest disk change\n");
  assert.equal(state.files[alpha.id].dirty, false);
  assert.equal(state.files[alpha.id].conflict, null);
});

test("regular save blocks stale disk while overwrite writes the protected draft", async () => {
  const state = editBigBrainDocument(
    createBigBrainDocumentState([alpha]),
    alpha.id,
    "# Alpha draft\n",
  );
  const writes = [];
  const dependencies = {
    read: async () => "# Alpha changed on disk\n",
    write: async (...args) => writes.push(args),
  };

  const blocked = await persistBigBrainDocument(
    state.files[alpha.id],
    "/vault",
    alpha,
    false,
    dependencies,
  );
  assert.deepEqual(blocked, {
    status: "conflict",
    diskContent: "# Alpha changed on disk\n",
  });
  assert.deepEqual(writes, []);

  const overwritten = await persistBigBrainDocument(
    state.files[alpha.id],
    "/vault",
    alpha,
    true,
    dependencies,
  );
  assert.deepEqual(overwritten, {
    status: "saved",
    savedContent: "# Alpha draft\n",
  });
  assert.deepEqual(writes, [["/vault", "notes/alpha.md", "# Alpha draft\n"]]);
});

test("autosave uses the original 800 ms debounce", () => {
  const calls = [];
  const cancel = scheduleBigBrainAutosave(
    () => calls.push("save"),
    (callback, delay) => {
      calls.push(delay);
      callback();
      return 42;
    },
    (timer) => calls.push(`clear:${timer}`),
  );

  assert.equal(BIG_BRAIN_AUTOSAVE_MS, 800);
  assert.deepEqual(calls, [800, "save"]);
  cancel();
  assert.deepEqual(calls, [800, "save", "clear:42"]);
});
