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

test("keeps same-path Sub-Brains distinct across independent vaults", () => {
  const corpus = projectCortexModules([
    module("vault-a", null, [
      note("cortex/index.md", "# Cortex"),
      note("cortex/team-brain/team-brain.md", "# Team Brain"),
      note("cortex/team-brain/note.md", "# Note\n\n[[team-brain]]"),
    ]),
    module("vault-b", null, [
      note("cortex/index.md", "# Cortex"),
      note("cortex/team-brain/team-brain.md", "# Team Brain"),
      note("cortex/team-brain/note.md", "# Note\n\n[[team-brain]]"),
    ]),
  ]);

  const vaultATeamId = "subbrain:vault-a:cortex/team-brain";
  const vaultBTeamId = "subbrain:vault-b:cortex/team-brain";
  assert.notEqual(vaultATeamId, vaultBTeamId);
  assert.ok(corpus.nodes.some((node) => node.id === vaultATeamId));
  assert.ok(corpus.nodes.some((node) => node.id === vaultBTeamId));
  assert.ok(
    corpus.edges.some(
      (edge) =>
        edge.source === "subbrain:vault-a:cortex" &&
        edge.target === vaultATeamId,
    ),
  );
  assert.ok(
    corpus.edges.some(
      (edge) =>
        edge.source === "subbrain:vault-b:cortex" &&
        edge.target === vaultBTeamId,
    ),
  );
  assert.ok(
    corpus.edges.some(
      (edge) =>
        edge.source === "file:vault-a:cortex/team-brain/note.md" &&
        edge.target === vaultATeamId,
    ),
  );
  assert.ok(
    corpus.edges.some(
      (edge) =>
        edge.source === "file:vault-b:cortex/team-brain/note.md" &&
        edge.target === vaultBTeamId,
    ),
  );
});

test("retains the verbatim vault title beside its synthesized graph label", () => {
  const source = module("personal-cortex", null, [note("note.md", "# Note")]);
  source.title = "Personal Cortex";

  const corpus = projectCortexModules([source]);
  const vault = corpus.nodes.find(
    (node) => node.id === "brain:vault:personal-cortex",
  );

  assert.equal(vault?.title, "Personal Cortex Brain");
  assert.equal(vault?.sourceTitle, "Personal Cortex");
});

test("folds root Big Brain metadata into its vault hub", () => {
  const corpus = projectCortexModules([
    module("personal", null, [
      note("index.md", "# Index"),
      note("log.md", "# Log"),
      note("AGENT_START.md", "# Start"),
      note("BRAIN_PROTOCOL.md", "# Protocol"),
      note("personal-protocol.md", "# Legacy protocol"),
      note(
        "note.md",
        "# Note\n\n[[index]] [[log]] [[AGENT_START]] [[BRAIN_PROTOCOL]] [[personal-protocol]]",
      ),
    ]),
  ]);

  const rootMetaIds = [
    "file:personal:index.md",
    "file:personal:log.md",
    "file:personal:AGENT_START.md",
    "file:personal:BRAIN_PROTOCOL.md",
    "file:personal:personal-protocol.md",
  ];
  for (const id of rootMetaIds) {
    assert.ok(!corpus.nodes.some((node) => node.id === id));
  }
  assert.ok(
    corpus.edges.some(
      (edge) =>
        edge.source === "file:personal:note.md" &&
        edge.target === "brain:vault:personal",
    ),
  );
  assert.ok(
    !corpus.edges.some(
      (edge) =>
        edge.source === "file:personal:note.md" &&
        rootMetaIds.includes(edge.target),
    ),
  );
});

test("keeps newly created empty folders while hiding their internal marker", () => {
  const corpus = projectCortexModules([
    module("personal", null, [note("notes/.brain-folder.md", "")]),
  ]);

  assert.ok(corpus.folders.some((folder) => folder.path === "notes"));
  assert.ok(!corpus.files.some((file) => file.name === ".brain-folder.md"));
  assert.ok(
    !corpus.nodes.some((node) => node.path === "notes/.brain-folder.md"),
  );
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
