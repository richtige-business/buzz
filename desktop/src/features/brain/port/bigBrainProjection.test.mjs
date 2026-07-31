import assert from "node:assert/strict";
import test from "node:test";

import { projectCortexRuntime } from "../lib/cortexSources.ts";
import { projectCortexModules } from "./bigBrainProjection.ts";

function module(id, parentId, files) {
  return {
    id,
    title: id,
    parentId,
    source: "local",
    visibility: "private",
    files,
  };
}

function note(path, body) {
  return { path, content: body };
}

test("promotes anchored folders, resolves wiki links, and returns complete folder scope", () => {
  const corpus = projectCortexModules([
    module("personal-cortex", null, [
      note("cortex/index.md", "---\ntype: project\n---\n# Cortex"),
    ]),
    module("personal-cortex:cortex/team-brain", "personal-cortex", [
      note(
        "cortex/team-brain/team-brain.md",
        "---\ntype: project\n---\n# Team Brain",
      ),
      note(
        "cortex/team-brain/concepts/alpha.md",
        "---\ntype: concept\nstatus: active\n---\n# Alpha\n\n[[beta|Beta]]",
      ),
      note(
        "cortex/team-brain/concepts/beta.md",
        "---\ntype: concept\n---\n# Beta",
      ),
    ]),
  ]);

  const cortex = corpus.folders.find((folder) => folder.path === "cortex");
  const team = corpus.folders.find(
    (folder) => folder.path === "cortex/team-brain",
  );
  assert.equal(cortex?.isSubBrain, true);
  assert.equal(cortex?.anchorFileId, "file:personal-cortex:cortex/index.md");
  assert.equal(team?.isSubBrain, true);
  assert.equal(
    team?.anchorFileId,
    "file:personal-cortex:cortex/team-brain/team-brain.md",
  );

  const alphaId = "file:personal-cortex:cortex/team-brain/concepts/alpha.md";
  const betaId = "file:personal-cortex:cortex/team-brain/concepts/beta.md";
  assert.ok(
    corpus.edges.some(
      (edge) =>
        edge.kind === "wiki" &&
        edge.source === alphaId &&
        edge.target === betaId,
    ),
  );

  const teamScope = corpus.scopes.find(
    (scope) =>
      scope.type === "folder" && scope.folderPath === "cortex/team-brain",
  );
  assert.deepEqual(new Set(teamScope?.nodeIds), new Set([alphaId, betaId]));
});

test("projects every live Cortex runtime snapshot", async () => {
  let publish = () => {};
  const runtime = {
    async load() {
      return [
        module("personal-cortex", null, [note("cortex/first.md", "# First")]),
      ];
    },
    async subscribe(onUpdate) {
      publish = onUpdate;
      return () => {};
    },
  };
  const projected = projectCortexRuntime(runtime);

  const initial = await projected.load();
  assert.equal(initial.files[0]?.path, "cortex/first.md");

  let update;
  await projected.subscribe((corpus) => {
    update = corpus;
  });
  publish([
    module("personal-cortex", null, [note("cortex/second.md", "# Second")]),
  ]);
  assert.equal(update?.files[0]?.path, "cortex/second.md");
});
