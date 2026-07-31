import assert from "node:assert/strict";
import test from "node:test";

import {
  buildBrainComposition,
  buildScopedBrainComposition,
  changeBrainView,
  effectiveMountedModuleIds,
  initialMountedModuleIds,
  reconcileMountedModuleIds,
  toggleMountedModule,
} from "./brainViewState.ts";

const modules = [
  {
    id: "personal",
    title: "Personal",
    parentId: null,
    source: "local",
    visibility: "private",
    files: [
      {
        path: "notes/one.md",
        content: "---\ntags: [shared]\n---\n# One",
      },
    ],
  },
  {
    id: "research",
    title: "Research",
    parentId: null,
    source: "relay",
    visibility: "shared",
    files: [
      {
        path: "notes/two.md",
        content: "---\ntags: [shared]\n---\n# Two",
      },
    ],
  },
];

test("mount toggle changes the composed graph nodes", () => {
  const mounted = new Set(["personal", "research"]);
  assert.equal(buildBrainComposition(modules, mounted).graph.nodes.length, 2);

  const next = toggleMountedModule(mounted, "research");
  assert.deepEqual([...next], ["personal"]);
  assert.equal(buildBrainComposition(modules, next).graph.nodes.length, 1);
});

test("view changes retain the selected document", () => {
  const state = {
    mode: "document",
    selectedDocumentId: "notes/one",
  };

  assert.deepEqual(changeBrainView(state, "graph"), {
    mode: "graph",
    selectedDocumentId: "notes/one",
  });
  assert.deepEqual(changeBrainView(state, "brain"), {
    mode: "brain",
    selectedDocumentId: "notes/one",
  });
});

test("scoped composition limits the 2D graph to one mounted Sub-Brain", () => {
  const nestedModules = [modules[0], { ...modules[1], parentId: "personal" }];

  const scoped = buildScopedBrainComposition(
    nestedModules,
    new Set(["personal"]),
    "research",
  );
  assert.deepEqual(
    scoped.graph.nodes.map((node) => node.id),
    ["notes/two"],
  );
});

test("an unscoped view reuses the active composition instead of laying it out again", () => {
  const mounted = new Set(["personal", "research"]);
  const active = buildBrainComposition(modules, mounted);

  assert.equal(
    buildScopedBrainComposition(modules, mounted, null, active),
    active,
  );
});

test("initial mounts select roots while descendants remain effectively mounted", () => {
  const nestedModules = [modules[0], { ...modules[1], parentId: "personal" }];
  const mounted = initialMountedModuleIds(nestedModules);

  assert.deepEqual([...mounted], ["personal"]);
  assert.deepEqual(
    [...effectiveMountedModuleIds(nestedModules, mounted)],
    ["personal", "research"],
  );
});

test("source refresh preserves an intentionally empty mount selection", () => {
  assert.deepEqual([...reconcileMountedModuleIds(new Set(), modules)], []);
  assert.deepEqual(
    [...reconcileMountedModuleIds(new Set(["personal", "missing"]), modules)],
    ["personal"],
  );
});

test("source reconciliation preserves the mount Set when no ids changed", () => {
  const mounted = new Set(["personal", "research"]);

  assert.equal(reconcileMountedModuleIds(mounted, modules), mounted);
});
