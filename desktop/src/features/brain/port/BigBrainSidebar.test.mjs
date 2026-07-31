import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  BigBrainSidebar,
  buildBigBrainSidebarModel,
  buildBigBrainFileLintMap,
  resolveBigBrainRootHoverScopeId,
} from "./BigBrainSidebar.tsx";
import {
  BigBrainShell,
  createInitialBigBrainShellState,
  resolveCreatedDocumentId,
  resolveBigBrainHeaderTitle,
} from "./BigBrainShell.tsx";
import { projectCortexModules } from "./bigBrainProjection.ts";

const vaultId = "personal-cortex";
const cortexFolderId = `folder:${vaultId}:cortex`;
const agentsFolderId = `folder:${vaultId}:cortex/agents`;
const notesFolderId = `folder:${vaultId}:cortex/agents/notes`;
const cortexAnchorId = `file:${vaultId}:cortex/index.md`;
const agentsAnchorId = `file:${vaultId}:cortex/agents/agents-brain.md`;
const memoryFileId = `file:${vaultId}:cortex/agents/notes/memory-keeper.md`;

function file(id, name, path, body = `# ${name.replace(/\.md$/i, "")}`) {
  return {
    id,
    name,
    path,
    content: body,
    body,
    frontmatter: {},
    wikiLinks: [],
    moduleId: vaultId,
    moduleTitle: "Cortex",
    vaultId,
    folderId: path.includes("/")
      ? `folder:${vaultId}:${path.split("/").slice(0, -1).join("/")}`
      : null,
    source: "local",
    visibility: "private",
  };
}

function corpus() {
  return {
    files: [
      file(cortexAnchorId, "index.md", "cortex/index.md", "# Cortex"),
      file(
        agentsAnchorId,
        "agents-brain.md",
        "cortex/agents/agents-brain.md",
        "# Agents Brain",
      ),
      file(
        memoryFileId,
        "memory-keeper.md",
        "cortex/agents/notes/memory-keeper.md",
        "# Memory Keeper",
      ),
    ],
    folders: [
      {
        id: cortexFolderId,
        name: "cortex",
        path: "cortex",
        vaultId,
        parentId: null,
        fileIds: [cortexAnchorId],
        folderIds: [agentsFolderId],
        moduleIds: [vaultId],
        isSubBrain: true,
        anchorFileId: cortexAnchorId,
      },
      {
        id: agentsFolderId,
        name: "agents",
        path: "cortex/agents",
        vaultId,
        parentId: cortexFolderId,
        fileIds: [agentsAnchorId],
        folderIds: [notesFolderId],
        moduleIds: [vaultId],
        isSubBrain: true,
        anchorFileId: agentsAnchorId,
      },
      {
        id: notesFolderId,
        name: "notes",
        path: "cortex/agents/notes",
        vaultId,
        parentId: agentsFolderId,
        fileIds: [memoryFileId],
        folderIds: [],
        moduleIds: [vaultId],
        isSubBrain: false,
        anchorFileId: null,
      },
    ],
    rootFolderIds: [cortexFolderId],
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
        id: `brain:vault:${vaultId}`,
        title: "Cortex Brain",
        path: `brain://${vaultId}`,
        weight: 1,
        vaultId,
        moduleId: vaultId,
        subBrain: true,
      },
      {
        id: `subbrain:${vaultId}:cortex/agents`,
        title: "Agents Brain",
        path: `brain://${vaultId}/cortex/agents`,
        weight: 1,
        vaultId,
        moduleId: vaultId,
        subBrain: true,
      },
      {
        id: memoryFileId,
        title: "memory-keeper",
        path: "cortex/agents/notes/memory-keeper.md",
        weight: 1,
        vaultId,
        moduleId: vaultId,
      },
    ],
    edges: [],
    scopes: [
      {
        id: `vault:${vaultId}`,
        type: "vault",
        vaultId,
        moduleId: vaultId,
        folderPath: null,
        nodeIds: [memoryFileId],
      },
      {
        id: agentsFolderId,
        type: "folder",
        vaultId,
        moduleId: vaultId,
        folderPath: "cortex/agents",
        nodeIds: [memoryFileId],
      },
      {
        id: notesFolderId,
        type: "folder",
        vaultId,
        moduleId: vaultId,
        folderPath: "cortex/agents/notes",
        nodeIds: [memoryFileId],
      },
      {
        id: `file:${memoryFileId}`,
        type: "file",
        vaultId,
        moduleId: vaultId,
        folderPath: "cortex/agents/notes",
        nodeIds: [memoryFileId],
      },
    ],
  };
}

test("promotes the original top-level Sub-Brains and keeps nested folders/files", () => {
  const model = buildBigBrainSidebarModel(corpus());

  assert.equal(model.vaults[0]?.title, "Cortex");
  assert.deepEqual(
    model.sections.map((section) => section.folder.id),
    [agentsFolderId],
  );
  assert.equal(model.sections[0]?.children[0]?.folder.id, notesFolderId);
  assert.deepEqual(
    model.sections[0]?.children[0]?.files.map((entry) => entry.id),
    [memoryFileId],
  );
  assert.equal(model.sections[0]?.scopeId, agentsFolderId);
});

test("groups multiple projected top-level folders under one Cortex vault", () => {
  const projected = projectCortexModules([
    {
      id: vaultId,
      title: "Cortex",
      parentId: null,
      source: "local",
      visibility: "private",
      files: [
        { path: "agents/index.md", content: "# Agents" },
        { path: "agents/memory-keeper.md", content: "# Memory Keeper" },
        { path: "memory/index.md", content: "# Memory" },
        { path: "memory/working-memory.md", content: "# Working Memory" },
      ],
    },
  ]);

  const model = buildBigBrainSidebarModel(projected);

  assert.equal(model.vaults.length, 1);
  assert.equal(model.vaults[0]?.title, "Cortex");
  assert.deepEqual(
    model.sections.map((section) => section.title),
    ["Agents", "Memory"],
  );
  assert.deepEqual(
    model.sections.map((section) => section.scopeId),
    [`folder:${vaultId}:agents`, `folder:${vaultId}:memory`],
  );
});

test("renders Big Brain and Sub-Brain dropdowns with scoped files and no checkbox tree", () => {
  const html = renderToStaticMarkup(
    React.createElement(BigBrainSidebar, {
      corpus: corpus(),
      selectedDocumentId: memoryFileId,
      defaultExpandedIds: ["brain:root", agentsFolderId, notesFolderId],
      onDocumentSelect() {},
      onScopeSelect() {},
      onHoverScope() {},
    }),
  );

  assert.match(html, />Big Brain</);
  assert.match(html, /aria-label="Collapse Big Brain"/);
  assert.match(html, />Cortex</);
  assert.match(html, />Agents</);
  assert.match(html, /aria-label="Collapse Agents"/);
  assert.match(html, />notes</);
  assert.match(html, />memory-keeper</);
  assert.match(html, new RegExp(`data-scope-id="${agentsFolderId}"`));
  assert.match(html, /aria-current="page"/);
  assert.doesNotMatch(html, /type="checkbox"/);
  assert.doesNotMatch(html, /Mount|Unmount|composition/i);
});

test("root hover resolves to the original first-vault scope instead of clearing focus", () => {
  const model = buildBigBrainSidebarModel(corpus());
  assert.equal(resolveBigBrainRootHoverScopeId(model), `vault:${vaultId}`);
});

test("resolves a created Markdown or Sub-Brain anchor after the live vault refresh", () => {
  assert.equal(
    resolveCreatedDocumentId(corpus(), "cortex/agents/notes/memory-keeper.md"),
    memoryFileId,
  );
  assert.equal(resolveCreatedDocumentId(corpus(), "missing.md"), null);
});

test("renders the original add and per-folder action affordances", () => {
  const html = renderToStaticMarkup(
    React.createElement(BigBrainSidebar, {
      corpus: corpus(),
      defaultExpandedIds: ["brain:root", agentsFolderId],
      onDocumentSelect() {},
      onScopeSelect() {},
      onHoverScope() {},
      onAddBrain() {},
      onCreateMarkdown() {},
      onCreateFolder() {},
      onCreateSubBrain() {},
      onSetBrainColor() {},
      onDeleteSubBrain() {},
    }),
  );

  assert.match(html, />Add Brain</);
  assert.match(html, /aria-label="New Markdown file"/);
  assert.match(html, /aria-label="Create folder"/);
  assert.match(html, /aria-label="New Sub-Brain"/);
  assert.match(html, /aria-label="Set Brain colour"/);
  assert.match(html, /aria-label="Delete sub-brain"/);
});

test("renders dirty, unresolved-link and bare-frontmatter indicators", () => {
  const data = corpus();
  data.files = data.files.map((entry) =>
    entry.id === memoryFileId
      ? {
          ...entry,
          content: "# Memory Keeper\n\n[[Missing Note]]",
          body: "# Memory Keeper\n\n[[Missing Note]]",
          wikiLinks: [{ target: "Missing Note", alias: null }],
        }
      : entry,
  );
  data.edges = [
    {
      id: `wiki:${memoryFileId}->unresolved:Missing Note`,
      source: memoryFileId,
      target: "unresolved:Missing Note",
      kind: "wiki",
      unresolved: true,
    },
  ];

  assert.deepEqual(buildBigBrainFileLintMap(data).get(memoryFileId), {
    unresolved: true,
    bare: true,
  });

  const html = renderToStaticMarkup(
    React.createElement(BigBrainSidebar, {
      corpus: data,
      dirtyDocumentIds: new Set([memoryFileId]),
      defaultExpandedIds: [agentsFolderId, notesFolderId],
      onDocumentSelect() {},
      onScopeSelect() {},
      onHoverScope() {},
    }),
  );
  assert.match(html, /aria-label="unsaved"/);
  assert.match(html, /title="Has unresolved links"/);
  assert.doesNotMatch(html, /title="No frontmatter"/);
});

test("binds hover semantics to the complete root, section and folder rows", async () => {
  const source = await readFile(
    new URL("./BigBrainSidebar.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    source,
    /data-big-brain-root-row[\s\S]{0,500}onMouseEnter[\s\S]{0,200}onMouseLeave/,
  );
  assert.match(
    source,
    /data-sidebar-section[\s\S]{0,500}onMouseEnter[\s\S]{0,200}onMouseLeave/,
  );
  assert.match(
    source,
    /data-sidebar-branch-row[\s\S]{0,500}onMouseEnter[\s\S]{0,200}onMouseLeave/,
  );
});

test("renders the original Big Brain header controls without exposing the source path", () => {
  const sourcePath = "/Users/example/Desktop/private-cortex";
  const html = renderToStaticMarkup(
    React.createElement(BigBrainShell, {
      corpus: corpus(),
      sourcePath,
      onSourceReload() {},
    }),
  );

  assert.match(html, /data-big-brain-shell="true"/);
  assert.match(html, /<h1[^>]*>Big Brain<\/h1>/);
  assert.match(html, /Search documents, brains…/);
  assert.match(html, />Editor</);
  assert.match(html, />Graph</);
  assert.match(html, />Brain</);
  assert.match(html, /aria-label="Open source settings"/);
  assert.doesNotMatch(html, new RegExp(sourcePath.replaceAll("/", "\\/")));
  assert.doesNotMatch(html, /Cortex vault path/);
});

test("starts in the graph with the first document selected like the original store", () => {
  assert.deepEqual(createInitialBigBrainShellState(corpus()), {
    view: "graph",
    selectedDocumentId: cortexAnchorId,
    previewNodeId: null,
  });
});

test("uses Big Brain for the all-graph and the vault name for scoped/editor context", () => {
  const data = corpus();
  assert.equal(
    resolveBigBrainHeaderTitle(data, {
      view: "graph",
      selectedDocumentId: memoryFileId,
      activeScopeId: null,
      previewNodeId: null,
    }),
    "Big Brain",
  );
  assert.equal(
    resolveBigBrainHeaderTitle(data, {
      view: "editor",
      selectedDocumentId: memoryFileId,
      activeScopeId: null,
      previewNodeId: null,
    }),
    "Cortex",
  );
  assert.equal(
    resolveBigBrainHeaderTitle(data, {
      view: "graph",
      selectedDocumentId: memoryFileId,
      activeScopeId: agentsFolderId,
      previewNodeId: null,
    }),
    "Cortex",
  );

  data.files = data.files.map((entry) => ({
    ...entry,
    moduleTitle: "Cortex Brain",
  }));
  assert.equal(
    resolveBigBrainHeaderTitle(data, {
      view: "editor",
      selectedDocumentId: memoryFileId,
      activeScopeId: agentsFolderId,
      previewNodeId: null,
    }),
    "Cortex Brain",
    "the source vault title is preserved verbatim",
  );
});

test("wires synthetic Big Brain/Sub-Brain previews through the shared shell owner", async () => {
  const sidebarSource = await readFile(
    new URL("./BigBrainSidebar.tsx", import.meta.url),
    "utf8",
  );
  const shellSource = await readFile(
    new URL("./BigBrainShell.tsx", import.meta.url),
    "utf8",
  );
  const graphSource = await readFile(
    new URL("./BigBrainGraph.tsx", import.meta.url),
    "utf8",
  );

  assert.match(sidebarSource, /onScopeSelect\(BIG_BRAIN_SIDEBAR_ROOT_ID\)/);
  assert.match(shellSource, /previewNodeId=\{previewNodeId\}/);
  assert.match(shellSource, /onDocumentPreview=\{setPreviewNodeId\}/);
  assert.match(graphSource, /previewNodeId\?: string \| null/);
  assert.doesNotMatch(
    graphSource,
    /corpus\.files\.some\(\(file\) => file\.id === id\) \? id : null/,
  );
});

test("BrainScreen loads the live projected corpus into BigBrainShell", async () => {
  const source = await readFile(
    new URL("../ui/BrainScreen.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /createBigBrainCortexRuntime/);
  assert.match(source, /<BigBrainShell/);
  assert.doesNotMatch(source, /<Input/);
  assert.doesNotMatch(source, /Cortex vault path/);
  assert.doesNotMatch(source, /buildBrainComposition|BrainGraphFlow/);
});
